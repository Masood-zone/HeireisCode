import { describe, expect, it } from 'vitest';
import { initialState, reduce, type State } from './transcript';
import type { AgentEvent } from './api';

let seq = 0;
const run = (events: Array<Record<string, unknown>>, from: State = initialState) =>
  events.reduce((s, e) => reduce(s, { seq: ++seq, ...e } as AgentEvent), from);

describe('transcript', () => {
  it('streams text into one assistant block and closes it', () => {
    const s = run([
      { type: 'turn_start', text: 'hi', notes: [], expanded: null },
      { type: 'request_start', step: 1 },
      { type: 'text_delta', text: 'Hel' },
      { type: 'text_delta', text: 'lo' },
      { type: 'reply_end' },
      { type: 'turn_end', stats: {} },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'assistant']);
    expect(s.items[1]).toMatchObject({ text: 'Hello', streaming: false });
    expect(s.running).toBe(false);
  });

  it('drops an empty reply that only called tools, and fills in tool results', () => {
    const s = run([
      { type: 'turn_start', text: 'x', notes: [], expanded: null },
      { type: 'reply_end' },
      { type: 'tool_use', id: 't1', name: 'read_file', input: { path: 'a' } },
      { type: 'tool_result', id: 't1', name: 'read_file', summary: 'Read 3 lines' },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'tool']);
    expect(s.items[1]).toMatchObject({ summary: 'Read 3 lines', isError: false });
    expect(s.running).toBe(true);
  });

  it('tracks pending approvals until they are closed or the turn ends', () => {
    const req = { type: 'permission_request', id: 'p1', tool: 'write_file', kind: 'file writes', title: 'Create file', preview: null, question: 'q', subject: null, options: [] };
    let s = run([{ type: 'turn_start', text: 'x', notes: [], expanded: null }, req]);
    expect(s.pending.map((p) => p.id)).toEqual(['p1']);
    s = run([{ type: 'request_closed', id: 'p1', choice: 'yes' }], s);
    expect(s.pending).toEqual([]);
    s = run([req, { type: 'turn_end', stats: { interrupted: true } }], s);
    expect(s.pending).toEqual([]);
    expect(s.items.at(-1)).toMatchObject({ kind: 'notice', text: 'Stopped.' });
  });

  it('records mode and model changes and errors', () => {
    const s = run([{ type: 'mode', mode: 'plan' }, { type: 'model', model: 'nvidia:x' }, { type: 'turn_error', message: 'boom' }]);
    expect(s).toMatchObject({ mode: 'plan', model: 'nvidia:x', error: 'boom', running: false });
  });
});
