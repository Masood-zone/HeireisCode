// /btw: a quick side question, answered from the conversation so far without tools.
// The question and answer are not added to the conversation, so the main task is not affected,
// and it can run while a reply is still streaming (it works on a copy of the history).
import { streamChat } from './api.js';
import { keysFor } from './providers.js';

export const BTW_INSTRUCTION =
  'This is a quick side question asked while you work on the main task. Answer only this question, briefly, ' +
  'from what you already know in this conversation. Do not continue or redo the main task here, and do not use tools.';

// Stands in for the reply that is still being written, so the side question is answered on its own.
export const IN_PROGRESS = '(Still working on the request above; that answer is not finished yet.)';

/** The messages to send for a side question: a copy of the history, with unfinished tool calls closed. */
export function asideMessages(messages, question) {
  const copy = structuredClone(messages);
  // A reply that is still running may have asked for tools whose results aren't in yet: the API
  // rejects a history like that, so answer them in the copy.
  for (let i = copy.length - 1; i >= 0; i--) {
    const m = copy[i];
    if (m.role === 'assistant' && m.tool_calls) {
      const answered = new Set(copy.slice(i + 1).filter((x) => x.role === 'tool').map((x) => x.tool_call_id));
      for (const tc of m.tool_calls) {
        if (!answered.has(tc.id)) copy.push({ role: 'tool', tool_call_id: tc.id, content: 'Still running (the main task is in progress).' });
      }
      break;
    }
    if (m.role === 'user') break;
  }
  // The main reply isn't in the history until it's done: without this, the model answers the
  // waiting request and the side question together.
  if (copy.at(-1)?.role !== 'assistant' || copy.at(-1)?.tool_calls) copy.push({ role: 'assistant', content: IN_PROGRESS });
  copy.push({ role: 'user', content: `<btw>${question}</btw>\n${BTW_INSTRUCTION}` });
  return copy;
}

/** Ask a side question. onText(chunk) streams the answer; resolves to the whole answer. */
export async function askAside(session, question, { signal, onText } = {}) {
  const r = await streamChat({
    provider: session.provider,
    keys: keysFor(session.provider, session.providers, session.settings),
    model: session.model,
    messages: asideMessages(session.messages, question),
    thinking: false,
    maxTokens: 4096,
    signal,
    on: { onContent: (t) => onText?.(t) },
  });
  return r.content;
}
