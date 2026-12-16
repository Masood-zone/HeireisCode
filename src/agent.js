// The agent loop: ask the model, run any tools it calls, feed results back, repeat.
// It prints nothing itself. Everything that happens is reported through io.emit(event), so the
// same loop drives the interactive terminal (render.js), print/JSON mode (print.js) and the SDK.
//
// Events:
//   { type: 'request_start', step }               a model request is starting
//   { type: 'thinking_delta', text }              reasoning text (only when thinking is on)
//   { type: 'text_delta', text }                  answer text
//   { type: 'tool_delta', name, path, chars }     a tool call is being streamed
//   { type: 'reply_end' }                         the streamed reply is over (or was aborted)
//   { type: 'assistant', content, tool_calls, usage, finishReason }
//   { type: 'tool_use', id, name, input }
//   { type: 'tool_result', id, name, summary, isError, content }
//   { type: 'retry', seconds, reason }
//   { type: 'notice', level: 'info'|'warn'|'error', text }
//   { type: 'compacted', before, after }          older history was replaced by a summary
//   { type: 'mode', mode }                        the permission mode changed (a plan was approved)
import { streamChat, isAbort, DEFAULT_MAX_TOKENS, DEFAULT_IDLE_MS } from './api.js';
import { enabledToolSchemas, runTool, describeCall, LABELS } from './tools.js';
import { keysFor, resolveModel, specOf } from './providers.js';
import { runHooks } from './hooks.js';
import { shouldCompact, compactHistory, isContextOverflow } from './compact.js';

// No limit on model requests per turn by default: the agent works until the task is done
// (Esc / Ctrl+C interrupts). --max-turns <n> or "maxTurns" in settings sets a cap.
export const DEFAULT_MAX_STEPS = Infinity;

const MODE_LINE = {
  auto: 'Permission mode: Auto. Reads, edits inside the project, web access and safe commands run without asking; risky commands (deleting, pushing, installing globally, anything outside the project) ask the user first.',
  manual: 'Permission mode: Manual. The user approves every action, reads included, so batch your work and avoid needless tool calls.',
  plan: 'Permission mode: Plan. You are only planning: explore with read-only tools (read_file, list_dir, search, web_search, web_fetch, read-only commands such as git status/diff/log) and do NOT create, edit or move files or run commands that change anything; those calls are refused. ' +
    'Investigate until you know exactly what to change, ask the user if something important is unclear, then call exit_plan_mode with a concise Markdown plan: a # title, the goal, the files to change and how, the ordered steps, and how you will verify the result. ' +
    'Never ask "shall I proceed?" in plain text: exit_plan_mode is how the user approves. When they approve, the mode switches and you implement the plan.',
  ultracode: 'Permission mode: UltraCode. Nothing asks for approval and paths outside the project and .env files are allowed. You are fully responsible: double-check destructive actions (deleting, force-pushing, dropping data) before running them, and never expose secrets you read.',
};

export function systemPrompt(cwd, mode = 'auto') {
  const os = process.platform === 'win32' ? 'Windows (shell: PowerShell)' : process.platform;
  return `You are HeireisChat, an interactive CLI coding assistant running in the user's terminal.

Environment:
- Working directory (project root): ${cwd}
- OS: ${os}
- Date: ${new Date().toISOString().slice(0, 10)}

You can use tools to read, search, create and edit files, run shell commands, fetch web pages, search the web, track tasks, and load skills.
Rules:
- Use tools to look at the project instead of guessing. Read a file before editing it.
- Prefer edit_file for changes to existing files; use write_file for new files.
- Your output per reply is limited. For a file longer than about 250 lines, write_file the first part, then add the rest with append_file in later calls.
- When building something with several files (e.g. index.html, styles.css, script.js), create every file the others reference.
- Project structure matters to this user. Before creating files in an existing project, look at its layout (list_dir with depth 3) and put new code where code of the same kind already lives, using the same naming style. Keep layers separate: thin routes/pages, input handling in controllers or route handlers, domain logic in services, queries in repositories or the ORM client, types per feature. Use kebab-case file names unless the project already uses another convention. Load the project-architecture skill when creating a project or adding folders.
- When asked to improve, refactor, clean up, organize or restructure existing work, load the project-architecture skill and follow its restructure playbook: survey the whole tree first, list concrete problems with paths, then actually make the changes (move_file for moves, then fix every import it reports), remove verified duplicates and leftovers, run the type-check/build/tests, and update HEIREIS.md to match. Don't stop at suggestions or cosmetic edits.
- For a task with 3 or more steps, plan it with todo_write first and keep the list up to date as you work.
- Use web_search and web_fetch for documentation or facts you aren't sure about; don't invent APIs.
- ${MODE_LINE[mode] ?? MODE_LINE.auto} If the user denies an action, respect it.
- Paths are relative to the project root.${mode === 'ultracode' ? '' : ' .env files are off limits.'}
- Keep answers short and direct. Use Markdown sparingly (short lists, \`code\`, fenced code blocks).
- When the task is done, give a one or two sentence summary of what you did.`;
}

/** Max tokens per reply for a provider: NVIDIA keeps HEIREIS_MAX_TOKENS or 64k, others their own safe limit. */
export const replyLimit = (provider, settings = {}) =>
  settings.maxTokens ?? (provider.type === 'nvidia' ? DEFAULT_MAX_TOKENS : provider.maxTokens ?? 8192);

/** Errors worth switching to the fallback model for: busy, down, unreachable, stalled or not allowed. */
export const fallbackWorthy = (e) => {
  const s = e?.status;
  return s === 0 || s === 429 || s === 401 || s === 403 || s === 404 || (s >= 500 && s < 600);
};

/** Add one reply's numbers to a stats object (a turn's, or the session's running totals). */
export function addUsage(t, reply) {
  t.requests = (t.requests ?? 0) + 1;
  t.inTokens = (t.inTokens ?? 0) + (reply.usage?.prompt_tokens ?? 0);
  t.outTokens = (t.outTokens ?? 0) + (reply.usage?.completion_tokens ?? 0);
  t.cachedTokens = (t.cachedTokens ?? 0) + (reply.cachedTokens ?? 0);
  const tm = reply.timing ?? {};
  if (tm.ttftMs != null) { t.ttftSum = (t.ttftSum ?? 0) + tm.ttftMs; t.ttftCount = (t.ttftCount ?? 0) + 1; }
  if (tm.tokensPerSec != null) { t.tpsSum = (t.tpsSum ?? 0) + tm.tokensPerSec; t.tpsCount = (t.tpsCount ?? 0) + 1; }
  if (reply.textToolCalls) t.textToolCalls = (t.textToolCalls ?? 0) + 1;
  return t;
}

/** Averages for display and JSON output. */
export const avgTtftMs = (t) => (t.ttftCount ? Math.round(t.ttftSum / t.ttftCount) : null);
export const avgTokensPerSec = (t) => (t.tpsCount ? Math.round((t.tpsSum / t.tpsCount) * 10) / 10 : null);

const hookCtx = (session, names) => ({ settings: session.settings, cwd: session.cwd, sessionId: session.id, names });

/**
 * Run one user turn. Mutates `session.messages`.
 * io: { emit(event), ask(question) → Promise<string> (interactive only), pause(), resume(label) }
 * Returns stats { requests, inTokens, outTokens, ms, interrupted, blocked, result }.
 */
export async function runTurn(session, userText, io = {}, signal = new AbortController().signal) {
  const emit = io.emit ?? (() => {});
  const stats = { requests: 0, inTokens: 0, outTokens: 0, cachedTokens: 0, retries: 0, fallback: null, ms: 0, interrupted: false, blocked: false, result: '' };
  const totals = (session.totals ??= { requests: 0, inTokens: 0, outTokens: 0, cachedTokens: 0, retries: 0, fallbacks: 0, turns: 0 });
  const t0 = Date.now();
  const save = () => { try { session.persist?.(); } catch { /* saving must never break a turn */ } };
  const warn = (list) => list.forEach((text) => emit({ type: 'notice', level: 'warn', text }));

  // UserPromptSubmit hooks may block the prompt or add context to it.
  const pre = await runHooks('UserPromptSubmit', { prompt: userText }, hookCtx(session));
  warn(pre.warnings);
  if (pre.blocked) {
    emit({ type: 'notice', level: 'error', text: `Prompt blocked by hook: ${pre.messages.join('; ')}` });
    stats.blocked = true;
    stats.ms = Date.now() - t0;
    return stats;
  }
  const content = pre.context.length ? `${userText}\n\n<hook_context>\n${pre.context.join('\n')}\n</hook_context>` : userText;
  session.messages.push({ role: 'user', content });
  save();

  const ctx = {
    cwd: session.cwd,
    signal,
    ask: io.ask,
    select: io.select,
    session,
    permissions: session.permissions,
    readRoots: session.readRoots ?? [],
    pauseSpinner: () => io.pause?.(),
    resumeSpinner: (label) => io.resume?.(label),
  };
  const maxSteps = Number(session.maxTurns) > 0 ? Number(session.maxTurns) : DEFAULT_MAX_STEPS;
  const fallback = fallbackTarget(session, emit);
  let active = null; // the fallback target once the main model has failed this turn
  let compactFailed = false;
  const compact = async (why) => {
    emit({ type: 'notice', level: 'info', text: why });
    try {
      const r = await compactHistory(session, { signal, emit, resume: io.resume, pause: io.pause });
      if (r) {
        emit({ type: 'notice', level: 'info', text: `Conversation compacted: ~${r.before.toLocaleString()} → ~${r.after.toLocaleString()} tokens` });
        save();
        return true;
      }
    } catch (e) {
      if (isAbort(e)) throw e;
      emit({ type: 'notice', level: 'warn', text: `Could not compact the conversation: ${String(e.message).slice(0, 300)}` });
    }
    compactFailed = true;
    return false;
  };

  try {
    for (let step = 0; step < maxSteps; step++) {
      if (!compactFailed && (await shouldCompact(session))) await compact('Context is nearly full, compacting the conversation…');
      emit({ type: 'request_start', step });
      stats.requests++;
      // Recomputed every step: approving a plan changes the mode, and with it the tools on offer.
      const tools = enabledToolSchemas(session.permissions);
      let reply;
      const target = active ?? { provider: session.provider, model: session.model, maxTokens: session.maxTokens };
      const sendTo = (t) => streamChat({
          provider: t.provider,
          keys: keysFor(t.provider, session.providers, session.settings),
          model: t.model,
          messages: session.messages,
          tools,
          thinking: session.thinking,
          maxTokens: t.maxTokens,
          idleMs: idleMs(session),
          // With a fallback model ready, don't sit through many minutes of "model busy" retries.
          busyRetries: fallback && !active ? 2 : undefined,
          signal,
          on: {
            onRetry: (seconds, reason) => { stats.retries++; totals.retries++; emit({ type: 'retry', seconds, reason }); },
            // Models may still emit some reasoning when thinking is off: hide it then.
            onReasoning: (text) => { if (session.thinking) emit({ type: 'thinking_delta', text }); },
            onContent: (text) => emit({ type: 'text_delta', text }),
            onToolDelta: (name, args) => emit({ type: 'tool_delta', name, path: /"path"\s*:\s*"([^"]+)"/.exec(args)?.[1], chars: args.length }),
          },
        });
      // Try the main model; if it's busy, down or refuses the key, switch to the fallback model
      // for the rest of this turn (the next turn starts on the main model again).
      const request = async () => {
        try {
          return await sendTo(target);
        } catch (e) {
          if (isAbort(e) || active || !fallback || !fallbackWorthy(e) || (e.partial && e.partial.length)) throw e;
          active = fallback;
          stats.fallback = specOf(fallback.provider, fallback.model);
          totals.fallbacks++;
          emit({ type: 'reply_end' });
          emit({ type: 'notice', level: 'warn', text: `${session.modelSpec} failed (${String(e.message).slice(0, 160)}). Using the fallback model ${stats.fallback} for the rest of this turn.` });
          emit({ type: 'request_start', step });
          stats.requests++;
          return await sendTo(active);
        }
      };
      try {
        try {
          reply = await request();
        } catch (e) {
          // The provider refused the request because the history is too long: compact and try once more.
          if (isAbort(e) || !isContextOverflow(e) || compactFailed) throw e;
          emit({ type: 'reply_end' });
          if (!(await compact('The conversation no longer fits the model\'s context, compacting…'))) throw e;
          emit({ type: 'request_start', step });
          stats.requests++;
          reply = await request();
        }
      } catch (e) {
        emit({ type: 'reply_end' });
        if (isAbort(e) && e.partial) session.messages.push({ role: 'assistant', content: e.partial + '\n[interrupted by user]' });
        throw e;
      }
      emit({ type: 'reply_end' });

      // stats.requests counts every attempt (above); addUsage counts replies, so keep requests aside.
      const req = stats.requests;
      addUsage(stats, reply);
      stats.requests = req;
      addUsage(totals, reply);
      if (reply.textToolCalls) emit({ type: 'notice', level: 'info', text: '(the model wrote its tool call as text; it was run as a normal tool call)' });
      if (reply.usage) {
        // Size of the conversation as of this reply = how full the context window is.
        session.contextTokens = (reply.usage.prompt_tokens ?? 0) + (reply.usage.completion_tokens ?? 0);
      }

      const assistant = { role: 'assistant', content: reply.content || '' };
      if (reply.toolCalls.length) assistant.tool_calls = reply.toolCalls;
      session.messages.push(assistant);
      if (reply.content) stats.result = reply.content;
      emit({ type: 'assistant', content: assistant.content, tool_calls: assistant.tool_calls, usage: reply.usage, finishReason: reply.finishReason,
        timing: reply.timing, cachedTokens: reply.cachedTokens, model: active ? stats.fallback : session.modelSpec });

      if (reply.finishReason === 'length' && !reply.toolCalls.length) {
        emit({ type: 'notice', level: 'info', text: '(reply cut off at the max token limit)' });
      }
      if (!reply.toolCalls.length) break;

      // Run each tool call in order. Every call must get a tool message back.
      let stop = false;
      for (const call of reply.toolCalls) {
        const name = call.function.name;
        if (stop || signal.aborted) {
          session.messages.push({ role: 'tool', tool_call_id: call.id, content: 'Skipped: the turn was stopped.' });
          continue;
        }
        let args;
        try { args = JSON.parse(call.function.arguments || '{}'); } catch (e) {
          // Usually the reply hit the output token limit partway through the arguments.
          // (api.js replaces these broken arguments with {} before the next request.)
          const cutOff = reply.finishReason === 'length';
          emit({ type: 'tool_use', id: call.id, name, input: { path: /"path"\s*:\s*"([^"]+)"/.exec(call.function.arguments)?.[1] }, malformed: true });
          const content = cutOff
            ? `Error: your reply was cut off at the output token limit while writing the arguments for ${name}, so nothing was done. ` +
              'Split large content into parts: call write_file with the first part (about 200 lines), then append_file for each further part, one call per reply.'
            : `Error: arguments were not valid JSON (${e.message}). Send the call again with valid JSON.`;
          emit({
            type: 'tool_result', id: call.id, name, isError: true, content,
            summary: cutOff ? `Reply hit the ${session.maxTokens.toLocaleString()}-token output limit mid-call; asking the model to split it up.`
              : 'The model sent malformed arguments; asking it to retry.',
          });
          session.messages.push({ role: 'tool', tool_call_id: call.id, content });
          continue;
        }

        emit({ type: 'tool_use', id: call.id, name, input: args });
        const names = [name, LABELS[name]];
        const preHook = await runHooks('PreToolUse', { tool_name: name, tool_input: args }, hookCtx(session, names));
        warn(preHook.warnings);
        let res;
        if (preHook.blocked) {
          const why = preHook.messages.join('; ');
          res = { summary: `Blocked by hook: ${why}`, result: `This tool call was blocked by a PreToolUse hook: ${why}`, isError: true };
        } else {
          res = await runTool(name, args, ctx);
          const postHook = await runHooks('PostToolUse', { tool_name: name, tool_input: args, tool_response: String(res.result).slice(0, 20_000) }, hookCtx(session, names));
          warn(postHook.warnings);
          if (postHook.blocked) res = { ...res, result: `${res.result}\n\nFeedback from a PostToolUse hook: ${postHook.messages.join('; ')}` };
        }
        emit({ type: 'tool_result', id: call.id, name, summary: res.summary, isError: !!res.isError, content: String(res.result) });
        session.messages.push({ role: 'tool', tool_call_id: call.id, content: String(res.result) });
        if (res.switchMode) {
          if (session.setMode) session.setMode(res.switchMode);
          else session.permissions.mode = res.switchMode;
          emit({ type: 'mode', mode: res.switchMode });
        }
        if (res.finalText) stats.result = res.finalText;
        if (res.stopTurn) stop = true;
      }
      save();
      if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      if (stop) break;
      if (step === maxSteps - 1) emit({ type: 'notice', level: 'info', text: `stopped after ${maxSteps} steps (--max-turns); say "continue" to keep going` });
    }
  } catch (e) {
    if (isAbort(e)) {
      stats.interrupted = true;
      // Ensure every tool call in the last assistant message has a result.
      fixDanglingToolCalls(session.messages);
    } else {
      throw e;
    }
  } finally {
    stats.ms = Date.now() - t0;
    totals.turns++;
    save();
  }

  const stopHook = await runHooks('Stop', { stats: { ...stats, result: undefined } }, hookCtx(session));
  warn(stopHook.warnings);
  return stats;
}

const idleMs = (session) => {
  const s = Number(session.settings?.streamIdleTimeout);
  return s > 0 ? s * 1000 : DEFAULT_IDLE_MS;
};

/** The fallback model from settings.fallbackModel as { provider, model, maxTokens }, or null. */
export function fallbackTarget(session, emit = () => {}) {
  const spec = session.settings?.fallbackModel;
  if (!spec || !session.providers) return null;
  try {
    const { provider, model } = resolveModel(spec, session.providers, session.settings);
    if (!provider?.available || !model) {
      if (!session._fallbackWarned) { session._fallbackWarned = true; emit({ type: 'notice', level: 'warn', text: `fallbackModel "${spec}" can't be used: no API key or model for ${provider?.name ?? spec}.` }); }
      return null;
    }
    if (provider.id === session.provider?.id && model === session.model) return null;
    return { provider, model, maxTokens: replyLimit(provider, session.settings) };
  } catch (e) {
    if (!session._fallbackWarned) { session._fallbackWarned = true; emit({ type: 'notice', level: 'warn', text: `fallbackModel: ${e.message}` }); }
    return null;
  }
}

export function fixDanglingToolCalls(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'assistant' && m.tool_calls) {
      const answered = new Set(messages.slice(i + 1).filter((x) => x.role === 'tool').map((x) => x.tool_call_id));
      for (const tc of m.tool_calls) {
        if (!answered.has(tc.id)) messages.push({ role: 'tool', tool_call_id: tc.id, content: 'Interrupted by user.' });
      }
      return;
    }
    if (m.role === 'user') return;
  }
}

// Re-exported for the renderer.
export { describeCall };
