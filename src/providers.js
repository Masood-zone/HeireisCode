import { DEFAULT_MAX_TOKENS } from './api.js';

// Model providers. Every provider speaks the OpenAI-compatible chat-completions API.
//
// Choose a model with a "spec": "provider:model", e.g. "groq:llama-3.3-70b-versatile",
// "nvidia:moonshotai/kimi-k3.1-pro" or "ollama:llama3:8b". A bare model name ("moonshotai/kimi-k3.1-pro")
// goes to the provider that lists it in `models`, otherwise to the default provider.
//
// Extra NVIDIA keys: every NVIDIA_API_KEY_<NAME> variable becomes its own provider
// "nvidia-<name>". Extra or changed providers can also be defined in settings.json:
//   "providers": { "nvidia-work": { "type": "nvidia", "keyEnv": "NVIDIA_WORK_KEY", "models": ["deepseek-ai/…"] },
//                  "my-proxy":    { "baseUrl": "https://example.com/v1", "keyEnv": "PROXY_KEY" } }
//
// `models` pins models to a provider: they show in the /model picker and a bare name resolves to it.
// Models you switch to with /model are saved in settings.models ("provider:model") and join the list.
// `contextWindows` declares a model's context window when the provider's model list doesn't report one.

const CONTEXT_400K = 400_000;
// NVIDIA models pinned for quick switching (/model, or -m nvidia:<model>). The 400K ones are listed in
// NVIDIA_400K; Qwen4's window comes from NIM's model list.
const NVIDIA_DEFAULT = 'qwen/qwen4-35b-a3b';
const NVIDIA_400K = ['moonshotai/kimi-k3.1-pro', 'nvidia/nemotron-3.5-super-vl-120b-a12b', 'z-ai/glm-5.3-flash'];
const NVIDIA_PINNED = [NVIDIA_DEFAULT, 'moonshotai/kimi-k3.1-pro', 'nvidia/nemotron-3.5-super-vl-120b-a12b', 'z-ai/glm-5.3-flash'];

const BUILTIN = {
  nvidia: {
    name: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', keyEnv: 'NVIDIA_API_KEY',
    rpm: 40, maxTokens: 65536, defaultModel: NVIDIA_DEFAULT, site: 'https://build.nvidia.com',
    models: NVIDIA_PINNED, contextWindows: Object.fromEntries(NVIDIA_400K.map((m) => [m, CONTEXT_400K])),
    // Request settings per model, from NVIDIA's model pages and live tests (see api.js streamChat).
    // keepReasoning: send the model's reasoning back during a tool loop (Qwen's and Kimi's chat
    // templates keep reasoning for messages after the last user turn). Sampling values follow the
    // vendors' published recommendations for thinking / non-thinking use; verify them with the evals.
    modelOptions: {
      // Default model. Qwen thinking is switched with chat_template_kwargs.enable_thinking.
      [NVIDIA_DEFAULT]: {
        keepReasoning: true,
        whenThinking: { temperature: 0.6, top_p: 0.95, top_k: 20 },
        whenNotThinking: { temperature: 0.7, top_p: 0.8, top_k: 20 },
      },
      'moonshotai/kimi-k3.1-pro': {
        keepReasoning: true,
        whenThinking: { temperature: 1.0 },
        whenNotThinking: { temperature: 0.6 },
      },
      // build.nvidia.com: text sampling temperature 1.0, top_p 0.95; reasoning via enable_thinking.
      'nvidia/nemotron-3.5-super-vl-120b-a12b': { temperature: 1.0, top_p: 0.95 },
      // NIM reference: clear_thinking should be true for chat; reasoning depth is reasoning_effort
      // (low | high | max, default max). enable_thinking=false does not stop it thinking; effort "low" does.
      'z-ai/glm-5.3-flash': {
        temperature: 1.0, top_p: 0.95, chatTemplateKwargs: { clear_thinking: true }, whenNotThinking: { reasoning_effort: 'low' },
        effort: { low: { reasoning_effort: 'low' }, medium: { reasoning_effort: 'high' }, high: { reasoning_effort: 'max' } },
      },
    },
  },
  openai: {
    name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY',
    maxTokensParam: 'max_completion_tokens', maxTokens: 16384, site: 'https://platform.openai.com/api-keys',
  },
  // Native Messages API client (api-anthropic.js): prompt caching, adaptive thinking, effort.
  anthropic: {
    name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', keyEnv: 'ANTHROPIC_API_KEY',
    maxTokens: 64000, defaultModel: 'claude-sonnet-5-5', site: 'https://console.anthropic.com',
    effortLevels: ['low', 'medium', 'high', 'xhigh', 'max'],
  },
  openrouter: { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', maxTokens: 16384, site: 'https://openrouter.ai/keys' },
  groq: { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', maxTokens: 8192, site: 'https://console.groq.com/keys' },
  together: { name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', keyEnv: 'TOGETHER_API_KEY', maxTokens: 8192, site: 'https://api.together.ai' },
  deepseek: { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', keyEnv: 'DEEPSEEK_API_KEY', maxTokens: 8192, defaultModel: 'deepseek-chat', site: 'https://platform.deepseek.com' },
  mistral: { name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY', maxTokens: 8192, site: 'https://console.mistral.ai' },
  gemini: { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', maxTokens: 16384, site: 'https://aistudio.google.com/apikey' },
  ollama: { name: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', keyEnv: null, local: true, maxTokens: 8192 },
  lmstudio: { name: 'LM Studio (local)', baseUrl: 'http://localhost:1234/v1', keyEnv: null, local: true, maxTokens: 8192 },
};

export const BUILTIN_IDS = Object.keys(BUILTIN);

/** All providers: built-in, auto-detected extra NVIDIA keys, and those from settings. */
export function getProviders(settings = {}) {
  const list = {};
  for (const [id, p] of Object.entries(BUILTIN)) list[id] = { id, type: id, ...p };

  for (const k of Object.keys(process.env).sort()) {
    const m = /^NVIDIA_API_KEY_([A-Z0-9_]+)$/i.exec(k);
    if (!m) continue;
    const id = 'nvidia-' + m[1].toLowerCase().replace(/_/g, '-');
    list[id] = { ...list.nvidia, id, name: `NVIDIA NIM (${m[1]})`, keyEnv: k, auto: true };
  }

  for (const [id, p] of Object.entries(settings.providers ?? {})) {
    const base = list[id] ?? list[p.type] ?? {};
    list[id] = { ...base, ...p, id, type: p.type || base.type || 'openai-compatible', name: p.name || base.name || id };
  }

  // Models you switched to (saved as "provider:model" in settings.models) join that provider's list.
  for (const spec of settings.models ?? []) {
    const i = String(spec).indexOf(':');
    const p = i > 0 ? list[spec.slice(0, i)] : null;
    if (p && !(p.models ?? []).includes(spec.slice(i + 1))) p.models = [...(p.models ?? []), spec.slice(i + 1)];
  }

  for (const p of Object.values(list)) {
    p.apiKey = p.apiKey || (p.keyEnv ? process.env[p.keyEnv] || null : null);
    p.available = !!(p.apiKey || p.local);
  }
  return list;
}

/** The provider to use when a model spec doesn't name one. */
export function defaultProvider(providers, settings = {}) {
  const wanted = providers[settings.provider || 'nvidia'];
  if (wanted?.available) return wanted;
  return Object.values(providers).find((p) => p.available && !p.local && p.defaultModel) ?? wanted ?? providers.nvidia;
}

/**
 * Turn a model spec into { provider, model }. Throws with a readable message if it can't.
 * "groq" alone means that provider's default model.
 */
export function resolveModel(spec, providers, settings = {}) {
  spec = String(spec ?? '').trim();
  if (!spec) {
    const p = defaultProvider(providers, settings);
    return { provider: p, model: p.defaultModel };
  }
  if (providers[spec]) {
    const p = providers[spec];
    if (!p.defaultModel) throw new Error(`${p.name} has no default model. Use ${spec}:<model>, or run "h-chat models ${spec}" to list them.`);
    return { provider: p, model: p.defaultModel };
  }
  const i = spec.indexOf(':');
  if (i > 0 && providers[spec.slice(0, i)]) return { provider: providers[spec.slice(0, i)], model: spec.slice(i + 1) };
  const owner = Object.values(providers).find((p) => p.available && p.models?.includes(spec))
    ?? Object.values(providers).find((p) => p.models?.includes(spec));
  if (owner) return { provider: owner, model: spec };
  return { provider: defaultProvider(providers, settings), model: spec };
}

/** The context window declared for a model in the provider's `contextWindows`, or null. */
export function pinnedContextWindow(provider, model) {
  const n = Number(provider?.contextWindows?.[model]);
  return n > 0 ? n : null;
}

export const specOf = (provider, model) => `${provider.id}:${model}`;

/** Max tokens per reply for a provider: NVIDIA keeps HEIREIS_MAX_TOKENS or 64k, others their own safe limit. */
export const replyLimit = (provider, settings = {}) =>
  settings.maxTokens ?? (provider.type === 'nvidia' ? DEFAULT_MAX_TOKENS : provider.maxTokens ?? 8192);

/**
 * Resolve a model spec from settings (fallbackModel, auxModel, planModel) into
 * { provider, model, maxTokens, spec }. Returns null when the spec is empty, and { error } when
 * it can't be used (unknown provider, no API key), so callers can warn once.
 */
export function resolveTarget(spec, providers, settings = {}) {
  if (!spec || !providers) return null;
  try {
    const { provider, model } = resolveModel(spec, providers, settings);
    if (!provider?.available || !model) return { error: `"${spec}" can't be used: no API key or model for ${provider?.name ?? spec}.` };
    return { provider, model, maxTokens: replyLimit(provider, settings), spec: specOf(provider, model) };
  } catch (e) {
    return { error: e.message };
  }
}

/**
 * API keys to try for a provider, in order. NVIDIA-type providers can fall back to the other
 * NVIDIA keys when theirs is refused for a model (401/403), unless settings say "keyFailover": false.
 */
export function keysFor(provider, providers, settings = {}) {
  const keys = provider.apiKey ? [provider.apiKey] : [];
  if (provider.type === 'nvidia' && settings.keyFailover !== false) {
    for (const p of Object.values(providers)) {
      if (p.type === 'nvidia' && p.apiKey && !keys.includes(p.apiKey)) keys.push(p.apiKey);
    }
  }
  return keys;
}
