import { describe, expect, it } from 'vitest';
import { initialState, reduce, type State } from './transcript';
import type { AgentEvent } from './api';

let seq = 0;
const run = (events: Array<Record<string, unknown>>, from: State = initialState) =>
  events.reduce((s, e) => reduce(s, { seq: ++seq, at: (e.at as number) ?? seq * 1000, ...e } as AgentEvent), from);
const start = { type: 'turn_start', text: 'hi', notes: [], expanded: null };

describe('transcript', () => {
  it('streams text into one answer block, then adds a footer with the stats', () => {
    const s = run([start, { type: 'request_start', step: 1 }, { type: 'text_delta', text: 'Hel' }, { type: 'text_delta', text: 'lo' },
      { type: 'reply_end' }, { type: 'turn_end', stats: { ms: 4000, requests: 1 } }]);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'assistant', 'footer']);
    expect(s.items[1]).toMatchObject({ text: 'Hello', streaming: false });
    expect(s.running).toBe(false);
    expect(s.outChars).toBe(5);
  });

  it('times thinking from its first delta to the first answer text', () => {
    const s = run([start, { type: 'thinking_delta', text: 'hmm', at: 10_000 }, { type: 'thinking_delta', text: '…', at: 12_000 },
      { type: 'text_delta', text: 'ok', at: 16_000 }]);
    expect(s.items[1]).toMatchObject({ kind: 'thinking', text: 'hmm…', startAt: 10_000, endAt: 16_000 });
    expect(s.items[2]).toMatchObject({ kind: 'assistant', text: 'ok', streaming: true });
  });

  it('drops an empty reply that only called tools, and fills in results with their display data', () => {
    const display = { kind: 'edit', path: 'a.ts', added: 1, removed: 0, hunks: [] };
    const s = run([start, { type: 'text_delta', text: '  ' }, { type: 'reply_end' },
      { type: 'tool_use', id: 't1', name: 'edit_file', input: { path: 'a.ts' } },
      { type: 'tool_result', id: 't1', name: 'edit_file', summary: 'Updated a.ts', display }]);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'tool']);
    expect(s.items[1]).toMatchObject({ summary: 'Updated a.ts', display, isError: false });
    expect(s.activity).toEqual({ phase: 'waiting' });
  });

  it('follows what the agent is doing for the status strip', () => {
    let s = run([start]);
    expect(s.activity.phase).toBe('waiting');
    s = run([{ type: 'tool_delta', name: 'edit_file', path: 'x.ts', chars: 10 }], s);
    expect(s.activity).toEqual({ phase: 'preparing', tool: 'edit_file', path: 'x.ts' });
    s = run([{ type: 'tool_use', id: 'r', name: 'run_command', input: { command: 'npm test' } }], s);
    expect(s.activity).toMatchObject({ phase: 'tool', tool: 'run_command' });
    s = run([{ type: 'retry', seconds: 5, reason: '429', at: 50_000 }], s);
    expect(s.activity).toEqual({ phase: 'retrying', until: 55_000, reason: '429' });
  });

  it('keeps the latest todo list, records compaction and marks a stopped turn', () => {
    const todos = [{ content: 'Read', status: 'completed' }, { content: 'Write', status: 'in_progress' }];
    const s = run([start, { type: 'tool_use', id: 'd', name: 'todo_write', input: { todos } },
      { type: 'tool_result', id: 'd', name: 'todo_write', summary: '', display: { kind: 'todos', todos } },
      { type: 'compacted', before: 142_000, after: 18_000 },
      { type: 'tool_use', id: 'r', name: 'run_command', input: {} },
      { type: 'turn_end', stats: { interrupted: true } }]);
    expect(s.todos).toEqual(todos);
    expect(s.items.find((i) => i.kind === 'compacted')).toMatchObject({ before: 142_000, after: 18_000 });
    expect(s.items.find((i) => i.kind === 'tool' && i.id === 'r')).toMatchObject({ summary: 'Stopped' });
    expect(s.stopped).toBe(true);
  });

  it('tracks pending approvals until they are closed or the turn ends', () => {
    const req = { type: 'permission_request', id: 'p1', tool: 'write_file', kind: 'file writes', title: 'Create file', preview: null, question: 'q', subject: null, options: [] };
    let s = run([start, req]);
    expect(s.pending.map((p) => p.id)).toEqual(['p1']);
    s = run([{ type: 'request_closed', id: 'p1', choice: 'yes' }], s);
    expect(s.pending).toEqual([]);
    s = run([req, { type: 'turn_end', stats: {} }], s);
    expect(s.pending).toEqual([]);
  });

  it('records mode and model changes and errors', () => {
    const s = run([{ type: 'mode', mode: 'plan' }, { type: 'model', model: 'nvidia:x' }, { type: 'turn_error', message: 'boom' }]);
    expect(s).toMatchObject({ mode: 'plan', model: 'nvidia:x', error: 'boom', running: false });
  });

  it('a transcript_reset clears the conversation but keeps mode and model, and a replay rebuilds it', () => {
    let s = run([{ type: 'mode', mode: 'plan' }, { type: 'model', model: 'nvidia:x' }, start, { type: 'text_delta', text: 'Hi' }, { type: 'turn_end', stats: {} }]);
    expect(s.items).toHaveLength(3);
    s = run([{ type: 'transcript_reset' }], s);
    expect(s.items).toEqual([]);
    expect(s.pending).toEqual([]);
    expect(s).toMatchObject({ mode: 'plan', model: 'nvidia:x' }); // the session settings survive
    s = run([{ type: 'turn_start', text: 'again', notes: [], expanded: null }, { type: 'text_delta', text: 'Ho' }, { type: 'turn_end', stats: {} }], s);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'assistant', 'footer']);
  });
});

describe('plans', () => {
  const planReq = { type: 'plan_request', id: 'plan_1', planMarkdown: '# P', file: null, options: [] };
  it('adds a plan card that records the answer and stays in the conversation', () => {
    let s = run([start, planReq]);
    expect(s.items.at(-1)).toMatchObject({ kind: 'plan', id: 'plan_1', choice: null });
    expect(s.pending.map((p) => p.id)).toEqual(['plan_1']);
    s = run([planReq], s); // replayed after a reconnect: still one card
    expect(s.items.filter((i) => i.kind === 'plan')).toHaveLength(1);
    s = run([{ type: 'request_closed', id: 'plan_1', choice: 'auto' }, { type: 'mode', mode: 'auto' }], s);
    expect(s.items.find((i) => i.kind === 'plan')).toMatchObject({ choice: 'auto' });
    expect(s.mode).toBe('auto');
  });
  it('an unanswered plan reads as "still planning" when the turn ends', () => {
    const s = run([start, { ...planReq, id: 'plan_2' }, { type: 'turn_end', stats: {} }]);
    expect(s.items.find((i) => i.kind === 'plan')).toMatchObject({ choice: 'keep' });
  });
});

describe('message editing (21)', () => {
  it('rewinds the conversation to just before the edited message and notes the files put back', () => {
    const s = run([
      start, // user 0
      { type: 'text_delta', text: 'one' }, { type: 'turn_end', stats: {} },
      { type: 'turn_start', text: 'two', notes: [], expanded: null }, // user 1
      { type: 'text_delta', text: 'two reply' },
      { type: 'edited', userIndex: 1, turns: 1, files: ['a.ts'], skipped: [] },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'assistant', 'footer', 'rewound']);
    expect(s.items[0]).toMatchObject({ kind: 'user', text: 'hi' });
    expect(s.items[3]).toMatchObject({ kind: 'rewound', label: 'Message edited', files: ['a.ts'], turns: 1 });
    expect(s.running).toBe(false);
  });

  it('leaves the conversation alone when the message is not there', () => {
    const s = run([start, { type: 'edited', userIndex: 5, turns: 0, files: [], skipped: [] }]);
    expect(s.items.map((i) => i.kind)).toEqual(['user']);
  });
});

describe('phase 5 events', () => {
  it('records rewinds, busy states and side questions', async () => {
    const { DISMISS_ASIDE } = await import('./transcript');
    let s = run([{ type: 'rewound', label: 'Add limiter', turns: 1, files: ['a.ts'], moved: 0, skipped: [] }, { type: 'busy', what: 'compacting' }]);
    expect(s.items.at(-1)).toMatchObject({ kind: 'rewound', label: 'Add limiter', files: ['a.ts'] });
    expect(s.busy).toBe('compacting');
    s = run([{ type: 'btw_start', id: 'b1', question: 'why?' }, { type: 'btw_delta', id: 'b1', text: 'Because ' }, { type: 'btw_delta', id: 'b1', text: 'so.' }, { type: 'btw_end', id: 'b1' }], s);
    expect(s.aside).toEqual({ id: 'b1', question: 'why?', text: 'Because so.', done: true, error: null });
    expect(s.items.filter((i) => i.kind === 'user')).toHaveLength(0); // not part of the conversation
    expect(reduce(s, DISMISS_ASIDE).aside).toBeNull();
  });
});
