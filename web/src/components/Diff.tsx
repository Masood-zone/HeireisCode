import { useMemo } from 'react';
import { lineDiff } from '../diff';

/** The diff of one edit: line numbers, + / − signs, green and red rows (tokens only). */
export function Diff({ hunks, maxRows = 400 }: { hunks: { startLine: number; old: string; new: string }[]; maxRows?: number }) {
  const rows = useMemo(() => hunks.flatMap((h, i) => [
    ...(i ? [{ type: 'gap' as const }] : []),
    ...lineDiff(h.old, h.new, h.startLine),
  ]), [hunks]);
  const shown = rows.slice(0, maxRows);
  return (
    <div className="overflow-x-auto font-mono text-[13px] leading-[1.75]" role="table" aria-label="Changes">
      {shown.map((r, i) => r.type === 'gap'
        ? <div key={i} className="border-y border-border bg-sidebar px-4 text-faint" role="row"><span role="cell" aria-label="lines skipped">⋯</span></div>
        : (
          <div key={i} role="row" className={`flex min-w-max ${r.type === 'add' ? 'bg-success-tint' : r.type === 'del' ? 'bg-danger-tint' : ''}`}>
            <span role="cell" className={`w-12 shrink-0 select-none pr-3 text-right ${r.type === 'del' ? 'text-danger' : 'text-faint'}`}>{r.type === 'del' ? r.oldNo : r.newNo}</span>
            <span role="cell" className={`w-5 shrink-0 select-none ${r.type === 'add' ? 'text-success' : r.type === 'del' ? 'text-danger' : ''}`} aria-label={r.type === 'add' ? 'added' : r.type === 'del' ? 'removed' : undefined}>
              {r.type === 'add' ? '+' : r.type === 'del' ? '−' : ' '}
            </span>
            <span role="cell" className="whitespace-pre pr-4">{r.text || ' '}</span>
          </div>
        ))}
      {rows.length > maxRows && <div className="px-4 py-1 text-faint">… {rows.length - maxRows} more lines</div>}
    </div>
  );
}
