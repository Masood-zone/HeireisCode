// What this session changed and read, worked out from the transcript (Changes, Session and Files tabs).
import type { Item } from './transcript';

export interface ChangedFile {
  path: string;
  added: number;
  removed: number;
  created: boolean;
  /** Diffs to show: each edit's hunks, or a written file's first lines as additions. */
  hunks: { startLine: number; old: string; new: string }[];
  movedFrom?: string;
}

const lines = (n: number, preview: string[]) => (preview.length && preview[preview.length - 1] === '' && preview.length === n ? n - 1 : n);

/** Files changed by the agent's file tools, in first-changed order. A rewind takes its files out again. */
export function changedFiles(items: Item[]): ChangedFile[] {
  const map = new Map<string, ChangedFile>();
  const get = (path: string) => {
    let f = map.get(path);
    if (!f) { f = { path, added: 0, removed: 0, created: false, hunks: [] }; map.set(path, f); }
    return f;
  };
  for (const it of items) {
    if (it.kind === 'rewound') { for (const p of it.files) map.delete(p); continue; }
    if (it.kind !== 'tool' || it.isError || !it.display) continue;
    const d = it.display;
    if (d.kind === 'edit') {
      const f = get(d.path);
      f.added += d.added; f.removed += d.removed; f.hunks.push(...d.hunks);
    } else if (d.kind === 'write') {
      const f = get(d.path);
      const n = lines(d.lines, d.preview);
      if (d.created) { f.created = true; f.added = n; f.removed = 0; } else { f.added += n; }
      f.hunks = [{ startLine: 1, old: '', new: d.preview.slice(0, 200).join('\n').replace(/\n$/, '') }];
    } else if (d.kind === 'append') {
      const f = get(d.path);
      f.added += lines(d.lines, d.preview);
      f.hunks.push({ startLine: d.startLine, old: '', new: d.preview.slice(0, 200).join('\n').replace(/\n$/, '') });
    } else if (d.kind === 'move') {
      const before = map.get(d.from);
      map.delete(d.from);
      const f = get(d.to);
      if (before) Object.assign(f, { ...before, path: d.to });
      f.movedFrom = before?.movedFrom ?? d.from;
    }
  }
  return [...map.values()];
}

/** Files the agent read or listed this session, most-read first. */
export function filesRead(items: Item[]): { path: string; reads: number; dir: boolean }[] {
  const map = new Map<string, { path: string; reads: number; dir: boolean }>();
  for (const it of items) {
    if (it.kind !== 'tool' || it.isError) continue;
    if (it.name !== 'read_file' && it.name !== 'list_dir') continue;
    const p = String(it.input.path ?? '.');
    const e = map.get(p) ?? { path: p, reads: 0, dir: it.name === 'list_dir' };
    e.reads++;
    map.set(p, e);
  }
  return [...map.values()].sort((a, b) => b.reads - a.reads || a.path.localeCompare(b.path));
}

/** The latest proposed plan in the conversation. */
export function latestPlan(items: Item[]): Extract<Item, { kind: 'plan' }> | null {
  for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'plan') return it; }
  return null;
}
