// HeireisChat Agent SDK: run the HeireisChat agent from your own Node.js code.
//
//   import { query } from 'heireischat-cli';
//   for await (const event of query({ prompt: 'List the files here', cwd: process.cwd() })) {
//     if (event.type === 'assistant') console.log(event.message.content);
//     if (event.type === 'result') console.log('done:', event.result);
//   }
//
// Events are the same as `h-chat -p --output-format stream-json`:
//   system/init → assistant / tool_result / system notices (→ stream_event with includePartialMessages) → result
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, loadSettings, merge, HOME } from './src/config.js';
import { createSession, startSession, resumeInto, expandSlash, prepareInput } from './src/session.js';
import { runTurn } from './src/agent.js';
import { loadSession, listSessions, findSession } from './src/sessions.js';
import { initEvent, streamEvent, resultEvent } from './src/print.js';
import { getProviders } from './src/providers.js';
import { listModels } from './src/api.js';
import { applyCredentials, isDevCheckout } from './src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Keys saved by `h-chat login` (plus .env files when running from a git checkout). */
function loadSecrets(cwd) {
  if (isDevCheckout(here)) loadEnv([cwd, here, HOME]);
  applyCredentials();
}

/**
 * Run one prompt. Options:
 *   prompt (required), cwd, model ("provider:model"), thinking, maxTurns, appendSystemPrompt,
 *   resume (session ID) or continue (true = latest session in cwd),
 *   permissionMode ('auto' | 'manual' | 'plan' | 'ultracode'), allowedTools [], disallowedTools [],
 *   dangerouslySkipPermissions (same as permissionMode 'ultracode'),
 *   canUseTool(name, input) → true | { behavior: 'allow' } | { behavior: 'deny', message },
 *   settings (merged over the settings files), skills: { paths: [], disabled: [], readClaudeDirs },
 *   includePartialMessages, signal (AbortSignal).
 * Nobody can answer a prompt here, so whatever the mode would ask about is refused unless
 * canUseTool or allowedTools allows it. In Auto (the default) that is only risky commands;
 * in Manual it is everything but todo lists and skills.
 */
export async function* query(options = {}) {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  loadSecrets(cwd);
  let settings = loadSettings(cwd);
  if (options.settings) settings = merge(settings, options.settings);
  if (options.skills) settings = merge(settings, { skills: options.skills });

  const session = createSession({
    cwd, settings, model: options.model, thinking: options.thinking, maxTurns: options.maxTurns,
    appendSystemPrompt: options.appendSystemPrompt,
    permissions: { mode: options.permissionMode, skip: options.dangerouslySkipPermissions, allow: options.allowedTools, deny: options.disallowedTools, canUseTool: options.canUseTool },
  });
  if (options.resume) {
    const found = findSession(options.resume, cwd);
    if (found.error) throw new Error(found.error);
    resumeInto(session, loadSession(found.cwd, found.id));
  } else if (options.continue) {
    const last = listSessions(cwd)[0];
    if (last) resumeInto(session, loadSession(cwd, last.id));
  }
  if (!session.provider.available) throw new Error(`${session.provider.name} has no API key (set ${session.provider.keyEnv}).`);

  const queue = [];
  let wake = null;
  let done = false;
  const push = (e) => { if (e) queue.push(e); wake?.(); };

  for (const w of await startSession(session)) push({ type: 'system', subtype: 'notice', session_id: session.id, level: 'warn', text: w });
  push(initEvent(session));

  const raw = String(options.prompt ?? '');
  const prompt = prepareInput(session, expandSlash(session, raw)?.text ?? raw).content;
  const signal = options.signal ?? new AbortController().signal;
  runTurn(session, prompt, { emit: (e) => push(streamEvent(session, e, options.includePartialMessages)) }, signal)
    .then((stats) => push(resultEvent(session, stats)), (err) => push(resultEvent(session, null, err)))
    .finally(() => { done = true; wake?.(); });

  for (;;) {
    if (queue.length) { yield queue.shift(); continue; }
    if (done) return;
    await new Promise((r) => { wake = r; });
    wake = null;
  }
}

/** Convenience: run a prompt and return just the final result event. */
export async function run(options) {
  let last = null;
  for await (const e of query(options)) if (e.type === 'result') last = e;
  return last;
}

/** Providers with their key status (never the key itself). */
export function providers(cwd = process.cwd()) {
  loadSecrets(cwd);
  return Object.values(getProviders(loadSettings(cwd))).map(({ apiKey, ...p }) => ({ ...p, hasKey: !!apiKey }));
}

export { listModels };
