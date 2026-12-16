// Streaming chat-completions client for any OpenAI-compatible provider (see providers.js).
import axios from 'axios';

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
  });

const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
export const isAbort = (e) => e?.name === 'AbortError' || e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED';

// Max tokens the model may write in ONE reply (not the context window). The model stops
// when it's done, so a high cap costs nothing; it just prevents cut-off files.
export const DEFAULT_MAX_TOKENS = Number(process.env.HEIREIS_MAX_TOKENS) || 65536;

const base = (provider) => provider.baseUrl.replace(/\/+$/, '');
const headersFor = (provider, key) => ({
  ...(key ? { Authorization: `Bearer ${key}` } : {}),
  ...(provider.headers ?? {}),
});

// ── Requests-per-minute tracking (per API key) ──────────────────────────────
const sentByKey = new Map();
const stamps = (key) => { let a = sentByKey.get(key); if (!a) sentByKey.set(key, (a = [])); return a; };
const prune = (a) => { const cutoff = Date.now() - 60_000; while (a.length && a[0] < cutoff) a.shift(); };

/** Requests sent in the last minute with this provider's (first) key. */
export function requestsLastMinute(provider) {
  const a = stamps(provider?.apiKey ?? provider?.id ?? '');
  prune(a);
  return a.length;
}

/** Wait (client side) if another request now would exceed the provider's per-minute limit. */
async function throttle(provider, key, onWait, signal) {
  if (!provider.rpm) return;
  const a = stamps(key ?? provider.id);
  prune(a);
  if (a.length < provider.rpm) return;
  const waitMs = a[0] + 60_000 - Date.now() + 250;
  onWait?.(Math.ceil(waitMs / 1000));
  await sleep(waitMs, signal);
}

async function readErrorBody(err) {
  const d = err.response?.data;
  if (!d) return err.message;
  if (typeof d.on === 'function') {
    let s = '';
    try { for await (const chunk of d) s += chunk; } catch { /* ignore */ }
    return s || err.message;
  }
  return typeof d === 'string' ? d : JSON.stringify(d);
}

// ── Model lists ─────────────────────────────────────────────────────────────
const modelCache = new Map();

/** All model IDs a provider offers (GET /models). Throws on failure. */
export async function listModels(provider) {
  const ck = provider.id + '|' + (provider.apiKey ?? '');
  if (modelCache.has(ck)) return modelCache.get(ck);
  const r = await axios.get(base(provider) + '/models', { headers: headersFor(provider, provider.apiKey), timeout: 10000 });
  const data = r.data?.data ?? r.data?.models ?? [];
  const models = data.map((m) => ({ ...m, id: m.id ?? m.name })).filter((m) => m.id);
  models.sort((a, b) => a.id.localeCompare(b.id));
  modelCache.set(ck, models);
  return models;
}

/**
 * Check that the provider accepts an API key (for `h-chat login`). Throws the request's error;
 * a 401 or 403 status means the key was refused. Some model lists are public (NVIDIA, OpenRouter),
 * so those providers get a request that needs a valid key.
 */
export async function verifyKey(provider, key) {
  const headers = headersFor(provider, key);
  if (provider.type === 'nvidia' && provider.defaultModel) {
    await axios.post(base(provider) + '/chat/completions',
      { model: provider.defaultModel, messages: [{ role: 'user', content: 'hi' }], max_tokens: 1, stream: false },
      { headers, timeout: 30000 });
  } else if (provider.type === 'openrouter') {
    await axios.get(base(provider) + '/key', { headers, timeout: 10000 });
  } else {
    await axios.get(base(provider) + '/models', { headers, timeout: 10000 });
  }
}

/**
 * The models to offer for a provider: its pinned `models` when it has some, otherwise (or with
 * all = true) everything GET /models returns. Throws only when the full list is needed and fails.
 */
export async function modelsFor(provider, { all = false } = {}) {
  if (!all && provider.models?.length) return provider.models.map((id) => ({ id, owned_by: id.split('/')[0] }));
  return listModels(provider);
}

/**
 * Info about one model (context window etc. when the provider reports it).
 * Returns the model's entry, null if the list loaded but doesn't contain it,
 * or undefined if the list couldn't be loaded.
 */
export async function fetchModelInfo(provider, model) {
  try {
    const all = await listModels(provider);
    return all.find((m) => m.id === model) ?? null;
  } catch {
    return undefined;
  }
}

/** True if s parses as a JSON object (what the API requires for tool-call arguments). */
export function isJsonObject(s) {
  try { const v = JSON.parse(s); return v !== null && typeof v === 'object' && !Array.isArray(v); } catch { return false; }
}

/**
 * The server rejects the whole request if any earlier tool call in the history has
 * invalid JSON arguments (e.g. a reply that was cut off mid-file). Send a cleaned copy.
 */
function sanitize(messages) {
  return messages.map((m) => {
    if (m.role !== 'assistant' || !m.tool_calls) return m;
    if (m.tool_calls.every((tc) => isJsonObject(tc.function.arguments))) return m;
    return {
      ...m,
      tool_calls: m.tool_calls.map((tc) => (isJsonObject(tc.function.arguments) ? tc : { ...tc, function: { ...tc.function, arguments: '{}' } })),
    };
  });
}

/**
 * Send a chat request and stream the reply.
 * provider: an entry from getProviders(); keys: API keys to try in order (failover on 401/403).
 * Callbacks: onReasoning(text), onContent(text), onToolDelta(name, args), onRetry(seconds, reason), onFirstToken().
 * Resolves to { content, toolCalls, usage, finishReason }.
 */
export async function streamChat({ provider, keys, model, messages, tools, thinking, maxTokens = DEFAULT_MAX_TOKENS, signal, on = {} }) {
  const isNvidia = provider.type === 'nvidia';
  const payload = {
    model,
    messages: sanitize(messages),
    [provider.maxTokensParam || 'max_tokens']: maxTokens,
    stream: true,
    ...(provider.streamUsage === false ? {} : { stream_options: { include_usage: true } }),
  };
  // Per-model request settings (provider.modelOptions), following each model's NVIDIA NIM example:
  // temperature, top_p, thinkingKey (chat-template key that switches thinking), chatTemplateKwargs,
  // extraBody, and whenThinking / whenNotThinking (body fields added only in that mode).
  const mo = provider.modelOptions?.[model] ?? {};
  if (!provider.noTemperature) payload.temperature = mo.temperature ?? (thinking ? 0.6 : 0.5);
  if (isNvidia) {
    payload.top_p = mo.top_p ?? 0.95;
    payload.chat_template_kwargs = { [mo.thinkingKey ?? 'enable_thinking']: !!thinking, ...(mo.chatTemplateKwargs ?? {}) };
  }
  if (tools?.length) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }
  Object.assign(payload, mo.extraBody ?? {}, (thinking ? mo.whenThinking : mo.whenNotThinking) ?? {}, provider.extraBody ?? {});

  const keyList = keys?.length ? keys : [provider.apiKey ?? null];
  let keyIdx = 0;
  let response;
  for (let attempt = 0; ; attempt++) {
    const key = keyList[keyIdx];
    await throttle(provider, key, (s) => on.onRetry?.(s, `local rate limit (${provider.rpm} req/min)`), signal);
    if (provider.rpm || key) stamps(key ?? provider.id).push(Date.now());
    try {
      response = await axios.post(base(provider) + '/chat/completions', payload, {
        headers: { ...headersFor(provider, key), Accept: 'text/event-stream' },
        responseType: 'stream',
        signal,
        timeout: 0,
      });
      break;
    } catch (err) {
      if (isAbort(err)) throw abortError();
      const status = err.response?.status;
      // A key that isn't allowed this model: try the next NVIDIA key, if there is one.
      if ((status === 401 || status === 403) && keyIdx + 1 < keyList.length) {
        await readErrorBody(err);
        keyIdx++;
        on.onRetry?.(0, `key refused (HTTP ${status}), trying another ${provider.name} key`);
        attempt--;
        continue;
      }
      const retryable = status === 429 || (status >= 500 && status < 600) || !status;
      // 503/429 mean the hosted model is busy: allow more (capped) retries than for other errors.
      const maxAttempts = status === 503 || status === 429 ? 7 : 4;
      if (!retryable || attempt >= maxAttempts) {
        const body = await readErrorBody(err);
        if (!status) throw new Error(`Network error reaching ${provider.name} (${base(provider)}): ${err.message}`);
        throw new Error(`${provider.name} HTTP ${status}: ${body}`);
      }
      const retryAfter = Number(err.response?.headers?.['retry-after']);
      const waitS = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : Math.min(2 ** (attempt + 1), 30);
      await readErrorBody(err); // drain the stream
      on.onRetry?.(waitS, status === 429 ? 'rate limited by server' : status ? `server error ${status}` : 'network error');
      await sleep(waitS * 1000, signal);
    }
  }

  let buffer = '';
  let content = '';
  let usage = null;
  let finishReason = null;
  let gotFirst = false;
  const calls = []; // indexed by tool_call.index

  const first = () => { if (!gotFirst) { gotFirst = true; on.onFirstToken?.(); } };

  try {
    for await (const chunk of response.data) {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const raw of lines) {
        const l = raw.trim();
        if (!l.startsWith('data:')) continue;
        const data = l.slice(5).trim();
        if (data === '[DONE]') continue;

        let json;
        try { json = JSON.parse(data); } catch { continue; }
        if (json.error) throw new Error(`${provider.name}: ${json.error.message ?? JSON.stringify(json.error)}`);
        if (json.usage) usage = json.usage;
        const choice = json.choices?.[0];
        if (!choice) continue;
        if (choice.finish_reason) finishReason = choice.finish_reason;
        const delta = choice.delta ?? {};

        const reasoning = delta.reasoning_content ?? delta.reasoning;
        if (reasoning) { first(); on.onReasoning?.(reasoning); }
        if (delta.content) { first(); content += delta.content; on.onContent?.(delta.content); }
        for (const tc of delta.tool_calls ?? []) {
          first();
          const slot = (calls[tc.index ?? 0] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
          if (tc.id) slot.id = tc.id;
          if (tc.function?.name) slot.function.name += tc.function.name;
          if (tc.function?.arguments) slot.function.arguments += tc.function.arguments;
          on.onToolDelta?.(slot.function.name, slot.function.arguments);
        }
      }
    }
  } catch (err) {
    if (isAbort(err) || signal?.aborted) {
      const e = abortError();
      e.partial = content;
      throw e;
    }
    throw err;
  }

  const toolCalls = calls.filter(Boolean).map((tc, i) => ({ ...tc, id: tc.id || `call_${Date.now()}_${i}` }));
  return { content, toolCalls, usage, finishReason };
}
