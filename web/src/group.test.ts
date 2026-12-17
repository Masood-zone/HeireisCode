import { describe, expect, it } from 'vitest';
import { exploreLabel, groupTurns, type ToolItem } from './group';
import type { Item } from './transcript';

const tool = (id: string, name: string, input: Record<string, unknown> = {}, done = true): ToolItem => ({
  kind: 'tool', key: `t${id}`, id, name, input, summary: done ? 'ok' : null, isError: false, content: null, display: null, startAt: 0, endAt: done ? 1 : null,
});
const user = (k: string): Item => ({ kind: 'user', key: k, text: k, notes: [], at: 0 });

describe('tool-row grouping', () => {
  it('folds consecutive reads, listings and searches into one Explored row', () => {
    const items: Item[] = [user('u1'), tool('1', 'read_file', { path: 'a' }), tool('2', 'search', { pattern: 'x' }), tool('3', 'read_file', { path: 'b' }),
      tool('4', 'edit_file', { path: 'a' }), tool('5', 'list_dir'), tool('6', 'read_file', { path: 'a' })];
    const [turn] = groupTurns(items);
    expect(turn.blocks.map((b) => b.kind)).toEqual(['explore', 'item', 'explore']);
    expect(exploreLabel((turn.blocks[0] as { tools: ToolItem[] }).tools)).toBe('Explored 2 files and 1 search');
    expect(exploreLabel((turn.blocks[2] as { tools: ToolItem[] }).tools)).toBe('Explored 1 file and 1 folder');
  });

  it('counts a file read twice once, and says Exploring while one runs', () => {
    expect(exploreLabel([tool('1', 'read_file', { path: 'a' }), tool('2', 'read_file', { path: 'a' })])).toBe('Explored 1 file');
    expect(exploreLabel([tool('1', 'search'), tool('2', 'search'), tool('3', 'list_dir', {}, false)])).toBe('Exploring 1 folder and 2 searches');
  });

  it('splits turns at user messages and keeps text between explore runs', () => {
    const items: Item[] = [user('u1'), tool('1', 'read_file'), { kind: 'assistant', key: 'a', text: 'hm', streaming: false }, tool('2', 'read_file'), user('u2'), tool('3', 'run_command')];
    const turns = groupTurns(items);
    expect(turns.map((t) => t.user?.key)).toEqual(['u1', 'u2']);
    expect(turns[0].blocks.map((b) => b.kind)).toEqual(['explore', 'item', 'explore']);
    expect(turns[1].blocks.map((b) => b.kind)).toEqual(['item']);
  });
});
