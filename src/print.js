// Print mode (h-chat -p): run one prompt without the interactive UI and write the answer to stdout.
//   --output-format text         the final answer only (default)
//   --output-format json         one JSON object with the answer, usage and session ID
//   --output-format stream-json  newline-delimited JSON events as they happen, then the result
import { runTurn, avgTtftMs, avgTokensPerSec } from './agent.js';
import { enabledToolSchemas } from './tools.js';

export const FORMATS = ['text', 'json', 'stream-json'];

/** Build the final result object (shared with the SDK). */
export function resultEvent(session, stats, error) {
  return {
    type: 'result',
    subtype: error ? 'error' : stats?.interrupted ? 'interrupted' : stats?.blocked ? 'blocked' : 'success',
    is_error: !!error || !!stats?.blocked,
    result: error ? String(error.message ?? error) : stats?.result ?? '',
    session_id: session.id,
    model: session.modelSpec,
    num_requests: stats?.requests ?? 0,
    duration_ms: stats?.ms ?? 0,
    usage: { input_tokens: stats?.inTokens ?? 0, output_tokens: stats?.outTokens ?? 0, cached_input_tokens: stats?.cachedTokens ?? 0 },
    timing: { avg_ttft_ms: stats ? avgTtftMs(stats) : null, avg_tokens_per_sec: stats ? avgTokensPerSec(stats) : null },
    retries: stats?.retries ?? 0,
    fallback_model: stats?.fallback ?? null,
  };
}

export function initEvent(session) {
  return {
    type: 'system', subtype: 'init', session_id: session.id, cwd: session.cwd,
    model: session.modelSpec, provider: session.provider.id,
    tools: enabledToolSchemas(session.permissions).map((t) => t.function.name),
    skills: [...session.skills.keys()],
  };
}

/** Map an agent event to a stream-json line (or null to skip it). */
export function streamEvent(session, e, partial) {
  const sid = session.id;
  switch (e.type) {
    case 'assistant': return {
      type: 'assistant', session_id: sid, model: e.model, message: { role: 'assistant', content: e.content, tool_calls: e.tool_calls ?? [] },
      usage: e.usage ?? null, cached_input_tokens: e.cachedTokens ?? 0,
      timing: e.timing ? { ttft_ms: e.timing.ttftMs, duration_ms: e.timing.ms, tokens_per_sec: e.timing.tokensPerSec, stream_retries: e.timing.streamRetries } : null,
    };
    case 'tool_result': return { type: 'tool_result', session_id: sid, tool_use_id: e.id, name: e.name, is_error: e.isError, content: e.content };
    case 'notice': return { type: 'system', subtype: 'notice', session_id: sid, level: e.level, text: e.text };
    case 'compacted': return { type: 'system', subtype: 'compact', session_id: sid, tokens_before: e.before, tokens_after: e.after };
    case 'retry': return { type: 'system', subtype: 'retry', session_id: sid, seconds: e.seconds, reason: e.reason };
    case 'text_delta': case 'thinking_delta': return partial ? { type: 'stream_event', session_id: sid, event: e } : null;
    default: return null;
  }
}

/** Returns the process exit code. */
export async function runPrint(session, prompt, { format = 'text', partial = false } = {}) {
  const write = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  const ac = new AbortController();
  process.once('SIGINT', () => ac.abort());

  if (format === 'stream-json') write(initEvent(session));
  const emit = (e) => {
    if (format === 'stream-json') { const o = streamEvent(session, e, partial); if (o) write(o); }
    else if (e.type === 'notice' && e.level !== 'info') process.stderr.write(`[${e.level}] ${e.text}\n`);
  };

  let stats, error;
  try {
    stats = await runTurn(session, prompt, { emit }, ac.signal);
  } catch (e) {
    error = e;
  }
  const res = resultEvent(session, stats, error);
  if (format === 'text') {
    if (error) process.stderr.write(`Error: ${res.result}\n`);
    else process.stdout.write(res.result.trimEnd() + '\n');
  } else {
    write(res);
  }
  return res.is_error ? 1 : 0;
}
