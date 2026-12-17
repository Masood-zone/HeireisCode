// Cavalry and Infantry in the page: the reducer keeps each agent's own transcript, the conversation
// draws a card where the agent was sent (nested for Infantry under Cavalry), and the summary line
// and side panel show who is working.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { allItems, initialState, reduce, type State } from '../transcript';
import type { AgentEvent } from '../api';
import { Conversation } from './Conversation';
import { ForcesTree, forcesSummary } from './Agents';

afterEach(cleanup);

let seq = 0;
const run = (events: Array<Record<string, unknown>>, from: State = initialState) =>
  events.reduce((s, e) => reduce(s, { seq: ++seq, at: (e.at as number) ?? seq * 1000, ...e } as AgentEvent), from);

const cav = { id: 'cavalry-1', rank: 'cavalry', parentId: null };
const inf = { id: 'infantry-2', rank: 'infantry', parentId: 'cavalry-1' };
const events = [
  { type: 'turn_start', text: 'refactor auth', notes: [], expanded: null },
  { type: 'tool_use', id: 'c1', name: 'send_cavalry', input: { description: 'refactor auth', objective: 'Split auth.' } },
  { type: 'agent_start', agent: cav, id: 'cavalry-1', rank: 'cavalry', agentType: 'cavalry', description: 'refactor auth', parentId: null, callId: 'c1', files: [], access: 'write', model: 'test:m', prompt: 'Split auth.' },
  { type: 'agent_status', agent: cav, id: 'cavalry-1', state: 'working', step: 1, requests: 1 },
  { type: 'tool_use', agent: cav, id: 'c2', name: 'send_infantry', input: { description: 'move session code', access: 'write', files: ['src/session.ts'] } },
  { type: 'agent_start', agent: inf, id: 'infantry-2', rank: 'infantry', agentType: 'infantry', description: 'move session code', parentId: 'cavalry-1', callId: 'c2', files: ['src/session.ts'], access: 'write', model: 'test:m' },
  { type: 'agent_status', agent: inf, id: 'infantry-2', state: 'working', step: 1, requests: 1 },
  { type: 'tool_use', agent: inf, id: 'c3', name: 'edit_file', input: { path: 'src/session.ts' } },
];

describe('agents in the transcript', () => {
  it('keeps each agent’s events in its own transcript, out of the main conversation', () => {
    const s = run(events);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'tool']);
    expect(s.agentOrder).toEqual(['cavalry-1', 'infantry-2']);
    expect(s.agents['cavalry-1'].items.map((i) => i.kind === 'tool' && i.name)).toEqual(['send_infantry']);
    expect(s.agents['infantry-2']).toMatchObject({ state: 'working', parentId: 'cavalry-1', files: ['src/session.ts'] });
    expect(allItems(s).filter((i) => i.kind === 'tool').map((i) => i.kind === 'tool' && i.name)).toEqual(['send_cavalry', 'send_infantry', 'edit_file']);
    expect(forcesSummary(s.agents, s.agentOrder)).toBe('Cavalry: refactor auth · 1 Infantry working');

    const done = run([
      { type: 'tool_result', agent: inf, id: 'c3', name: 'edit_file', summary: 'Updated', display: { kind: 'edit', path: 'src/session.ts', added: 3, removed: 1, hunks: [] } },
      { type: 'agent_end', agent: inf, id: 'infantry-2', state: 'done', report: 'Moved it.', changedFiles: ['src/session.ts'], stats: { requests: 2, inTokens: 900, outTokens: 100 } },
      { type: 'rate', used: 7, rpm: 40, waiting: 2, byWho: { main: 1, cavalry: 3, infantry: 3 } },
    ], s);
    expect(done.agents['infantry-2']).toMatchObject({ state: 'done', report: 'Moved it.', changedFiles: ['src/session.ts'] });
    expect(done.rate).toEqual({ used: 7, rpm: 40, waiting: 2, byWho: { main: 1, cavalry: 3, infantry: 3 } });
    // A turn that ends while an agent still runs leaves it stopped, not spinning forever.
    const ended = run([{ type: 'turn_end', stats: { interrupted: true } }], done);
    expect(ended.agents['cavalry-1'].state).toBe('stopped');
    expect(ended.agents['infantry-2'].state).toBe('done');
  });

  it('agents sent together get their cards at once, before their calls are announced', () => {
    const s = run([...events,
      { type: 'agent_start', agent: { id: 'infantry-3', rank: 'infantry', parentId: 'cavalry-1' }, id: 'infantry-3', rank: 'infantry', agentType: 'infantry', description: 'validate checkout', parentId: 'cavalry-1', callId: 'c4', files: ['src/checkout.ts'], access: 'write', model: 'test:m' },
      { type: 'agent_start', agent: { id: 'infantry-4', rank: 'infantry', parentId: null }, id: 'infantry-4', rank: 'infantry', agentType: 'infantry-scout', description: 'look around', parentId: null, callId: 'c5', files: [], access: 'read', model: 'test:m' },
    ]);
    expect(s.agents['cavalry-1'].items.filter((i) => i.kind === 'tool').map((i) => i.kind === 'tool' && i.id)).toEqual(['c2', 'c4']);
    expect(s.items.filter((i) => i.kind === 'tool').map((i) => i.kind === 'tool' && i.id)).toEqual(['c1', 'c5']);
    // The real announcement later fills in the input instead of adding a second row.
    const later = run([{ type: 'tool_use', agent: cav, id: 'c4', name: 'send_infantry', input: { description: 'validate checkout', prompt: 'Reject empty carts.' } }], s);
    const rows = later.agents['cavalry-1'].items.filter((i) => i.kind === 'tool' && i.id === 'c4');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ input: { prompt: 'Reject empty carts.' } });
  });

  it('a permission request from a soldier stays a request of the conversation', () => {
    const s = run([...events, { type: 'permission_request', agent: { id: 'infantry-2', rank: 'infantry', description: 'move session code' }, id: 'perm_1', tool: 'run_command', kind: 'commands', title: 'Run', preview: null, question: '?', subject: null, options: [] }]);
    expect(s.pending.map((p) => p.id)).toEqual(['perm_1']);
  });
});

describe('agent cards', () => {
  it('draws Cavalry where it was sent, with its Infantry nested inside and a stop button', async () => {
    const s = run(events);
    render(<Conversation items={s.items} running empty={null} sessionId="s1" agents={s.agents} agentOrder={s.agentOrder} />);
    const card = screen.getByRole('region', { name: 'Cavalry: refactor auth' });
    expect(within(card).getAllByText('Working').length).toBeGreaterThan(0);
    // Cavalry is open while it works, so its Infantry card shows inside it.
    const soldier = within(card).getByRole('region', { name: 'Infantry: move session code' });
    expect(within(soldier).getByText('src/session.ts')).toBeTruthy();
    expect(within(soldier).getByText('Editing src/session.ts…')).toBeTruthy(); // still running
    expect(within(soldier).getByRole('button', { name: /Stop this soldier/ })).toBeTruthy();
    // The soldier's own work is folded until opened.
    expect(within(soldier).queryByText('Editing')).toBeNull();
    await userEvent.click(within(soldier).getByRole('button', { expanded: false }));
    expect(within(soldier).getByText('Editing')).toBeTruthy();
  });

  it('shows the report when an agent is done, and an old sub-agent row when no agent is known', () => {
    const s = run([...events,
      { type: 'agent_end', agent: inf, id: 'infantry-2', state: 'done', report: 'Moved **it**.', changedFiles: ['src/session.ts'], stats: { requests: 2, inTokens: 900, outTokens: 100 } },
      { type: 'agent_end', agent: cav, id: 'cavalry-1', state: 'failed', report: null, changedFiles: [], stats: null },
      { type: 'tool_result', id: 'c1', name: 'send_cavalry', summary: 'failed', isError: true, content: 'Error: the general failed: boom' },
      { type: 'tool_use', id: 'old', name: 'task', input: { description: 'old style' } },
    ]);
    render(<Conversation items={s.items} running={false} empty={null} sessionId="s1" agents={s.agents} agentOrder={s.agentOrder} />);
    const card = screen.getByRole('region', { name: 'Cavalry: refactor auth' });
    expect(within(card).getAllByText('Failed').length).toBe(2); // the state chip and the report heading
    expect(within(card).getByText(/the general failed: boom/)).toBeTruthy();
    expect(within(card).queryByRole('button', { name: /Stop/ })).toBeNull();
    expect(screen.getByText('old style')).toBeTruthy();
  });

  it('the Forces tree nests Infantry under the Cavalry that sent it', () => {
    const s = run(events);
    render(<ForcesTree agents={s.agents} order={s.agentOrder} />);
    const tree = screen.getByRole('list', { name: 'Forces' });
    const top = within(tree).getAllByRole('listitem')[0];
    expect(within(top).getByText('refactor auth')).toBeTruthy();
    expect(within(top).getByText('move session code')).toBeTruthy();
  });
});
