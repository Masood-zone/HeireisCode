// Conversation compaction: when the history gets close to the model's context window, the
// older part is replaced by a model-written summary so a long task can keep going.
// Used automatically by the agent loop (agent.js) and on demand by /compact.
import { streamChat, fetchModelInfo } from './api.js';
import { keysFor, pinnedContextWindow } from './providers.js';

// Used when the provider doesn't report the model's context window.
export const FALLBACK_CONTEXT_WINDOW = 128_000;
// Compact when the conversation reaches this share of the context window.
export const DEFAULT_COMPACT_THRESHOLD = 0.8;
// Recent messages kept word for word after compacting, as a share of the context window.
const KEEP_RECENT_SHARE = 0.15;
// Each tool result is cut to this many characters in the text the summarizer reads.
const TOOL_RESULT_CHARS = 2_000;

/** Rough token count of a message list (about 4 characters per token). */
export function estimateTokens(messages) {
  return Math.round(JSON.stringify(messages).length / 4);
}

/** The model's context window, asking the provider once if nobody has yet. */
export async function contextWindowOf(session) {
  if (session.contextWindow) return session.contextWindow;
  if (session.settings?.contextWindow) return Number(session.settings.contextWindow);
  const pinned = pinnedContextWindow(session.provider, session.model);
  if (pinned) return (session.contextWindow = pinned);
  if (!session._windowLookedUp) {
    session._windowLookedUp = true;
    const info = await fetchModelInfo(session.provider, session.model);
    session.contextWindow = info?.context_window ?? info?.context_length ?? null;
    if (session.contextWindow) return session.contextWindow;
  }
  return FALLBACK_CONTEXT_WINDOW;
}

export const autoCompactEnabled = (session) => session.settings?.autoCompact !== false && process.env.HEIREIS_AUTO_COMPACT !== '0';

/** How full the context is: the larger of the last reported usage and an estimate of the history. */
export function currentTokens(session) {
  return Math.max(session.contextTokens || 0, estimateTokens(session.messages));
}

/** True when the conversation is big enough that it should be compacted before the next request. */
export async function shouldCompact(session) {
  if (!autoCompactEnabled(session)) return false;
  if (session.messages.length < 4) return false;
  const window = await contextWindowOf(session);
  const share = Number(session.settings?.autoCompactThreshold) || DEFAULT_COMPACT_THRESHOLD;
  return currentTokens(session) >= window * share;
}

/**
 * Where the kept, word-for-word tail starts. It never begins with a tool message (those must
 * follow the assistant message that called them), and leaves at least one message to summarize.
 * Returns messages.length when nothing should be kept.
 */
export function splitPoint(messages, keepTokens) {
  let i = messages.length;
  let size = 0;
  for (let j = messages.length - 1; j > 1; j--) {
    size += estimateTokens([messages[j]]);
    if (size > keepTokens) break;
    if (messages[j].role !== 'tool') i = j;
  }
  return i;
}

/** The conversation as plain text for the summarizer (tool output shortened). */
export function transcript(messages, maxChars) {
  const parts = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      const t = String(m.content ?? '');
      parts.push(`[tool result]\n${t.length > TOOL_RESULT_CHARS ? t.slice(0, TOOL_RESULT_CHARS) + `\n… (${t.length - TOOL_RESULT_CHARS} more characters)` : t}`);
      continue;
    }
    let s = `[${m.role}]\n${m.content ?? ''}`;
    for (const tc of m.tool_calls ?? []) {
      const a = String(tc.function?.arguments ?? '');
      s += `\n(called ${tc.function?.name} ${a.length > 600 ? a.slice(0, 600) + '…' : a})`;
    }
    parts.push(s);
  }
  let text = parts.join('\n\n');
  // If even the shortened text is too big, keep the start (the original task) and the most recent part.
  if (text.length > maxChars) {
    const head = Math.floor(maxChars * 0.25);
    text = text.slice(0, head) + '\n\n… (middle of the conversation omitted) …\n\n' + text.slice(text.length - (maxChars - head));
  }
  return text;
}

const SUMMARY_PROMPT = `You are compacting a long coding-assistant conversation so the work can continue in a fresh context.
Write a summary that lets the assistant carry on seamlessly without the original messages. Include:
1. The user's requests and goals, in their own words where it matters (quote key instructions).
2. What has been done so far: files created or changed (with paths) and what changed in them, commands run and their outcome.
3. Important facts learned: project structure, decisions made, errors hit and how they were fixed.
4. The current state: what is finished, what is in progress, and the exact next steps still to do.
Be specific (paths, function names, values). Do not include pleasantries. Do not call tools.`;

/**
 * Replace the older part of session.messages with a summary.
 * opts: { signal, instructions, emit, resume, pause }. Returns { before, after } token estimates,
 * or null if there was nothing to compact. Throws if the summary request fails.
 */
export async function compactHistory(session, { signal, instructions = '', emit = () => {}, resume, pause } = {}) {
  const msgs = session.messages;
  const system = msgs[0]?.role === 'system' ? msgs[0] : null;
  const body = system ? msgs.slice(1) : msgs.slice();
  if (body.length < 2) return null;

  const window = await contextWindowOf(session);
  const before = currentTokens(session);
  const cut = splitPoint([system ?? { role: 'system', content: '' }, ...body], Math.floor(window * KEEP_RECENT_SHARE)) - 1;
  const older = body.slice(0, cut);
  const recent = body.slice(cut);
  if (!older.length) return null;

  const todos = session.todos?.length
    ? `\n\nCurrent task list:\n${session.todos.map((t) => `- [${t.status}] ${t.content}`).join('\n')}`
    : '';
  const extra = instructions ? `\n\nAlso follow these instructions for the summary: ${instructions}` : '';
  // Leave room for the summary itself: give the summarizer about half the window.
  const text = transcript(older, Math.max(20_000, window * 2));

  resume?.('Compacting conversation');
  let reply;
  try {
    reply = await streamChat({
      provider: session.provider,
      keys: keysFor(session.provider, session.providers, session.settings),
      model: session.model,
      messages: [
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: `<conversation>\n${text}\n</conversation>${todos}${extra}\n\nWrite the summary now.` },
      ],
      thinking: false,
      maxTokens: Math.min(session.maxTokens || 8192, 8192),
      signal,
    });
  } finally {
    pause?.();
  }
  const summary = String(reply.content || '').trim();
  if (!summary) throw new Error('the model returned an empty summary');

  const note = `This conversation was compacted to save context. Summary of everything before this point:\n\n<summary>\n${summary}\n</summary>${todos}\n\nContinue the work from where it left off.`;
  let next;
  if (recent[0]?.role === 'user') {
    // Avoid two user messages in a row: fold the summary into the kept user message.
    next = [{ ...recent[0], content: `${note}\n\n---\n\n${recent[0].content}` }, ...recent.slice(1)];
  } else {
    next = [{ role: 'user', content: note }, ...recent];
  }
  session.messages = system ? [system, ...next] : next;
  session.contextTokens = estimateTokens(session.messages);
  session.compactions = (session.compactions || 0) + 1;
  emit({ type: 'compacted', before, after: session.contextTokens });
  return { before, after: session.contextTokens };
}

/** True if a request failed because the prompt didn't fit in the model's context window. */
export const isContextOverflow = (e) =>
  /context[_ ]length|context window|maximum context|too many tokens|prompt is too long|input is too long|reduce the length|max_tokens.*exceed|tokens? exceed/i.test(String(e?.message ?? ''));
