// Turns the session's event stream into what the page shows. Pure (times come from the events'
// `at` stamps), so it is easy to test and a reload that replays the events rebuilds the same page.
import type { AgentEvent, ApprovalRequest, Mode, Todo, ToolDisplay, TurnStats } from './api';

export type Item =
  | { kind: 'user'; key: string; text: string; notes: string[]; at: number; expanded?: string | null }
  | { kind: 'thinking'; key: string; text: string; startAt: number; endAt: number | null }
  | { kind: 'assistant'; key: string; text: string; streaming: boolean }
  | {
      kind: 'tool'; key: string; id: string; name: string; input: Record<string, unknown>;
      summary: string | null; isError: boolean; content: string | null; display: ToolDisplay | null;
      startAt: number; endAt: number | null;
    }
  | { kind: 'notice'; key: string; level: 'info' | 'warn' | 'error'; text: string }
  | { kind: 'compacted'; key: string; before: number; after: number }
  /** A proposed plan (screen 05). choice is set once it is answered: auto, manual or keep. */
  | { kind: 'plan'; key: string; id: string; markdown: string; file: string | null; choice: string | null }
  | { kind: 'footer'; key: string; stats: TurnStats }
  /** Files put back by a rewind or undo (20c). */
  | { kind: 'rewound'; key: string; label: string; files: string[]; turns: number; skipped: string[] };

/** A side question (16): shown in its own card, never part of the conversation. */
export interface Aside { id: string; question: string; text: string; done: boolean; error: string | null }

/** What the agent is doing right now, for the status strip. */
export type Activity =
  | { phase: 'idle' }
  | { phase: 'waiting' }
  | { phase: 'thinking' }
  | { phase: 'writing' }
  | { phase: 'preparing'; tool: string; path: string | null }
  | { phase: 'tool'; tool: string; input: Record<string, unknown> }
  | { phase: 'retrying'; until: number; reason: string };

export interface State {
  items: Item[];
  running: boolean;
  turnStart: number | null;
  /** Characters the model has streamed this turn (thinking + text); about 4 per token. */
  outChars: number;
  activity: Activity;
  pending: ApprovalRequest[];
  todos: Todo[];
  mode: Mode | null;
  model: string | null;
  error: string | null;
  /** The last turn was stopped by the user (the queue is not sent on its own then). */
  stopped: boolean;
  /** Something other than a reply holds the session ('compacting'). */
  busy: string | null;
  aside: Aside | null;
}

export const initialState: State = {
  items: [], running: false, turnStart: null, outChars: 0, activity: { phase: 'idle' },
  pending: [], todos: [], mode: null, model: null, error: null, stopped: false, busy: null, aside: null,
};

/** Close a streaming thinking or assistant block at the end of the list. */
function closeOpen(items: Item[], at: number): Item[] {
  const l = items[items.length - 1];
  if (!l) return items;
  if (l.kind === 'thinking' && l.endAt === null) return [...items.slice(0, -1), { ...l, endAt: at }];
  if (l.kind === 'assistant' && l.streaming) {
    return l.text.trim() ? [...items.slice(0, -1), { ...l, streaming: false }] : items.slice(0, -1);
  }
  return items;
}

const append = (s: State, item: Item, at: number): Item[] => [...closeOpen(s.items, at), item];

/** A page-side action (not from the server): hide the side question card. */
export const DISMISS_ASIDE = { type: 'btw_dismiss', seq: 0, at: 0 } as const;

export function reduce(s: State, e: AgentEvent | typeof DISMISS_ASIDE): State {
  if (e.type === 'btw_dismiss') return { ...s, aside: null };
  const at = e.at ?? 0;
  switch (e.type) {
    case 'turn_start':
      return {
        ...s, running: true, error: null, stopped: false, turnStart: at, outChars: 0, activity: { phase: 'waiting' },
        items: append(s, { kind: 'user', key: `u${e.seq}`, text: e.text, notes: e.notes ?? [], at, expanded: e.expanded }, at),
      };
    case 'request_start':
      return { ...s, activity: { phase: 'waiting' } };
    case 'thinking_delta': {
      const l = s.items[s.items.length - 1];
      const items = l?.kind === 'thinking' && l.endAt === null
        ? [...s.items.slice(0, -1), { ...l, text: l.text + e.text }]
        : append(s, { kind: 'thinking', key: `k${e.seq}`, text: e.text, startAt: at, endAt: null }, at);
      return { ...s, items, outChars: s.outChars + e.text.length, activity: { phase: 'thinking' } };
    }
    case 'text_delta': {
      const l = s.items[s.items.length - 1];
      const items = l?.kind === 'assistant' && l.streaming
        ? [...s.items.slice(0, -1), { ...l, text: l.text + e.text }]
        : append(s, { kind: 'assistant', key: `a${e.seq}`, text: e.text, streaming: true }, at);
      return { ...s, items, outChars: s.outChars + e.text.length, activity: { phase: 'writing' } };
    }
    case 'tool_delta':
      return { ...s, activity: { phase: 'preparing', tool: e.name, path: e.path ?? null } };
    case 'reply_end':
      return { ...s, items: closeOpen(s.items, at), activity: { phase: 'waiting' } };
    case 'tool_use':
      return {
        ...s, activity: { phase: 'tool', tool: e.name, input: e.input ?? {} },
        items: append(s, {
          kind: 'tool', key: `t${e.id}`, id: e.id, name: e.name, input: e.input ?? {},
          summary: null, isError: false, content: null, display: null, startAt: at, endAt: null,
        }, at),
      };
    case 'tool_result': {
      const todos = e.display?.kind === 'todos' ? e.display.todos : s.todos;
      return {
        ...s, todos, activity: { phase: 'waiting' },
        items: s.items.map((it) => (it.kind === 'tool' && it.id === e.id
          ? { ...it, summary: e.summary, isError: !!e.isError, content: e.content ?? null, display: e.display ?? null, endAt: at }
          : it)),
      };
    }
    case 'notice':
      return { ...s, items: append(s, { kind: 'notice', key: `n${e.seq}`, level: e.level, text: e.text }, at) };
    case 'retry':
      return { ...s, activity: { phase: 'retrying', until: at + e.seconds * 1000, reason: e.reason } };
    case 'compacted':
      return { ...s, items: append(s, { kind: 'compacted', key: `c${e.seq}`, before: e.before, after: e.after }, at) };
    case 'permission_request':
      return { ...s, pending: [...s.pending.filter((p) => p.id !== e.id), e] };
    case 'plan_request': {
      const known = s.items.some((it) => it.kind === 'plan' && it.id === e.id);
      return {
        ...s, pending: [...s.pending.filter((p) => p.id !== e.id), e],
        items: known ? s.items : append(s, { kind: 'plan', key: `p${e.id}`, id: e.id, markdown: e.planMarkdown, file: e.file, choice: null }, at),
      };
    }
    case 'request_closed':
      return {
        ...s, pending: s.pending.filter((p) => p.id !== e.id),
        items: s.items.map((it) => (it.kind === 'plan' && it.id === e.id ? { ...it, choice: e.choice } : it)),
      };
    case 'mode':
      return { ...s, mode: e.mode };
    case 'model':
      return { ...s, model: e.model };
    case 'turn_end': {
      const items = closeOpen(s.items, at).map((it) => (it.kind === 'tool' && it.endAt === null ? { ...it, endAt: at, summary: it.summary ?? 'Stopped' }
        : it.kind === 'plan' && it.choice === null ? { ...it, choice: 'keep' } : it));
      const stopped = !!e.stats?.interrupted;
      return {
        ...s, running: false, pending: [], activity: { phase: 'idle' }, stopped,
        items: [...items, { kind: 'footer', key: `f${e.seq}`, stats: e.stats ?? {} }],
      };
    }
    case 'rewound':
      return { ...s, items: append(s, { kind: 'rewound', key: `r${e.seq}`, label: e.label, files: e.files, turns: e.turns, skipped: e.skipped ?? [] }, at) };
    case 'busy':
      return { ...s, busy: e.what };
    case 'btw_start':
      return { ...s, aside: { id: e.id, question: e.question, text: '', done: false, error: null } };
    case 'btw_delta':
      return s.aside?.id === e.id ? { ...s, aside: { ...s.aside, text: s.aside.text + e.text } } : s;
    case 'btw_end':
      return s.aside?.id === e.id ? { ...s, aside: { ...s.aside, done: true, error: e.error ?? (e.stopped && !s.aside.text ? 'Stopped.' : null) } } : s;
    case 'turn_error':
      return { ...s, running: false, pending: [], activity: { phase: 'idle' }, error: e.message, items: closeOpen(s.items, at) };
    default:
      return s;
  }
}
