import { describe, expect, it } from 'vitest';
import { changedFiles, filesRead, latestPlan } from './changes';
import type { Item } from './transcript';
import type { ToolDisplay } from './api';

const tool = (id: string, name: string, display: ToolDisplay | null, input: Record<string, unknown> = {}, isError = false): Item => ({
  kind: 'tool', key: id, id, name, input, summary: 'ok', isError, content: null, display, startAt: 0, endAt: 1,
});

describe('changed files', () => {
  it('adds up edits per file, counts created files, and drops files a rewind put back', () => {
    const items: Item[] = [
      tool('1', 'edit_file', { kind: 'edit', path: 'a.ts', added: 2, removed: 1, hunks: [{ startLine: 1, old: 'x', new: 'y\nz' }] }),
      tool('2', 'write_file', { kind: 'write', path: 'b.ts', created: true, lines: 4, preview: ['1', '2', '3', ''] }),
      tool('3', 'edit_file', { kind: 'edit', path: 'a.ts', added: 1, removed: 0, hunks: [{ startLine: 9, old: '', new: 'w' }] }),
      tool('4', 'edit_file', { kind: 'edit', path: 'c.ts', added: 5, removed: 5, hunks: [] }, {}, true), // failed: no change
    ];
    let files = changedFiles(items);
    expect(files.map((f) => [f.path, f.added, f.removed, f.created, f.hunks.length])).toEqual([['a.ts', 3, 1, false, 2], ['b.ts', 3, 0, true, 1]]);
    files = changedFiles([...items, { kind: 'rewound', key: 'r', label: 'x', files: ['a.ts'], turns: 1, skipped: [] }]);
    expect(files.map((f) => f.path)).toEqual(['b.ts']);
  });

  it('follows a moved file', () => {
    const files = changedFiles([
      tool('1', 'edit_file', { kind: 'edit', path: 'old.ts', added: 1, removed: 0, hunks: [] }),
      tool('2', 'move_file', { kind: 'move', from: 'old.ts', to: 'new.ts', references: 0 }),
    ]);
    expect(files).toMatchObject([{ path: 'new.ts', added: 1, movedFrom: 'old.ts' }]);
  });

  it('lists files read, most-read first, and finds the latest plan', () => {
    const items: Item[] = [
      tool('1', 'read_file', null, { path: 'b.ts' }), tool('2', 'read_file', null, { path: 'a.ts' }), tool('3', 'read_file', null, { path: 'a.ts' }), tool('4', 'list_dir', null, { path: 'src' }),
      { kind: 'plan', key: 'p1', id: 'p1', markdown: '# one', file: null, choice: 'keep' },
      { kind: 'plan', key: 'p2', id: 'p2', markdown: '# two', file: null, choice: null },
    ];
    expect(filesRead(items).map((f) => [f.path, f.reads, f.dir])).toEqual([['a.ts', 2, false], ['b.ts', 1, false], ['src', 1, true]]);
    expect(latestPlan(items)?.markdown).toBe('# two');
  });
});
