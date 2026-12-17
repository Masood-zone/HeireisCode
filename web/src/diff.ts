// A line diff of an edit's old and new text, so unchanged lines inside the edit show as context
// (screen 02) instead of being both removed and added.

export interface DiffRow { type: 'ctx' | 'add' | 'del'; oldNo: number | null; newNo: number | null; text: string }

const MAX = 400; // beyond this many lines a side, skip the LCS and show remove-then-add

export function lineDiff(oldText: string, newText: string, startLine = 1): DiffRow[] {
  const a = oldText === '' ? [] : oldText.split('\n');
  const b = newText === '' ? [] : newText.split('\n');
  const rows: DiffRow[] = [];
  if (a.length > MAX || b.length > MAX) {
    a.forEach((t, i) => rows.push({ type: 'del', oldNo: startLine + i, newNo: null, text: t }));
    b.forEach((t, i) => rows.push({ type: 'add', oldNo: null, newNo: startLine + i, text: t }));
    return rows;
  }
  // Longest common subsequence table, filled from the end.
  const n = a.length, m = b.length;
  const lcs: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { rows.push({ type: 'ctx', oldNo: startLine + i, newNo: startLine + j, text: a[i] }); i++; j++; }
    else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) { rows.push({ type: 'add', oldNo: null, newNo: startLine + j, text: b[j] }); j++; }
    else { rows.push({ type: 'del', oldNo: startLine + i, newNo: null, text: a[i] }); i++; }
  }
  // Show removals before additions within each changed run, as readers expect.
  const out: DiffRow[] = [];
  let run: DiffRow[] = [];
  const flush = () => { out.push(...run.filter((r) => r.type === 'del'), ...run.filter((r) => r.type === 'add')); run = []; };
  for (const r of rows) { if (r.type === 'ctx') { flush(); out.push(r); } else run.push(r); }
  flush();
  return out;
}
