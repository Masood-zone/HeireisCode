// Turns the session's event stream into what the page shows. Pure, so it is easy to test.
import type { AgentEvent, ApprovalRequest, Mode } from './api';

export type Item =
  | { kind: 'user'; key: string; text: string; notes: string[] }
  | { kind: 'assistant'; key: string; text: string; thinking: string; streaming: boolean }
  | { kind: 'tool'; key: string; id: string; name: string; input: Record<string, unknown>; summary: string | null; isError: boolean }
  | { kind: 'notice'; key: string; level: 'info' | 'warn' | 'error'; text: string };

export interface State {
  items: Item[];
  running: boolean;
  pending: ApprovalRequest[];
  mode: Mode | null;
  model: string | null;
  error: string | null;
}

export const initialState: State = { items: [], running: false, pending: [], mode: null, model: null, error: null };

const last = (items: Item[]) => items[items.length - 1];

/** The assistant block being streamed into, starting a new one when needed. */
function streamingBlock(items: Item[], seq: number): [Item[], Extract<Item, { kind: 'assistant' }>] {
  const l = last(items);
  if (l?.kind === 'assistant' && l.streaming) return [items.slice(0, -1), l];
  return [items, { kind: 'assistant', key: `a${seq}`, text: '', thinking: '', streaming: true }];
}

export function reduce(state: State, e: AgentEvent): State {
  switch (e.type) {
    case 'turn_start':
      return {
        ...state, running: true, error: null,
        items: [...state.items, { kind: 'user', key: `u${e.seq}`, text: e.text, notes: e.notes ?? [] }],
      };
    case 'text_delta':
    case 'thinking_delta': {
      const [rest, block] = streamingBlock(state.items, e.seq);
      const next = e.type === 'text_delta' ? { ...block, text: block.text + e.text } : { ...block, thinking: block.thinking + e.text };
      return { ...state, items: [...rest, next] };
    }
    case 'reply_end': {
      const l = last(state.items);
      if (l?.kind !== 'assistant' || !l.streaming) return state;
      // An empty reply (it only called tools) leaves no block behind.
      const done = { ...l, streaming: false };
      return { ...state, items: [...state.items.slice(0, -1), ...(done.text || done.thinking ? [done] : [])] };
    }
    case 'tool_use':
      return { ...state, items: [...state.items, { kind: 'tool', key: `t${e.id}`, id: e.id, name: e.name, input: e.input ?? {}, summary: null, isError: false }] };
    case 'tool_result':
      return {
        ...state,
        items: state.items.map((it) => (it.kind === 'tool' && it.id === e.id ? { ...it, summary: e.summary, isError: !!e.isError } : it)),
      };
    case 'notice':
      return { ...state, items: [...state.items, { kind: 'notice', key: `n${e.seq}`, level: e.level, text: e.text }] };
    case 'retry':
      return { ...state, items: [...state.items, { kind: 'notice', key: `n${e.seq}`, level: 'warn', text: `${e.reason} · retrying in ${e.seconds}s` }] };
    case 'compacted':
      return { ...state, items: [...state.items, { kind: 'notice', key: `n${e.seq}`, level: 'info', text: 'Older messages were summarised to make room.' }] };
    case 'permission_request':
    case 'plan_request':
      return { ...state, pending: [...state.pending.filter((p) => p.id !== e.id), e] };
    case 'request_closed':
      return { ...state, pending: state.pending.filter((p) => p.id !== e.id) };
    case 'mode':
      return { ...state, mode: e.mode };
    case 'model':
      return { ...state, model: e.model };
    case 'turn_end':
      return { ...state, running: false, pending: [], items: closeStreaming(state.items, e.stats?.interrupted ? 'Stopped.' : null, e.seq) };
    case 'turn_error':
      return { ...state, running: false, pending: [], error: e.message, items: closeStreaming(state.items, null, e.seq) };
    default:
      return state;
  }
}

function closeStreaming(items: Item[], note: string | null, seq: number): Item[] {
  const out = items.map((it) => (it.kind === 'assistant' && it.streaming ? { ...it, streaming: false } : it));
  return note ? [...out, { kind: 'notice', key: `n${seq}`, level: 'info', text: note }] : out;
}
