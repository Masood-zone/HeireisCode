// Approval requests as data, and how the terminal draws them.
//
// The engine describes what it wants to do as plain data (tools.js permissionRequest / planRequest):
//   preview: { kind: 'path', path }
//          | { kind: 'search', pattern, path, glob }
//          | { kind: 'write', path, exists, startLine, lines: [], total }
//          | { kind: 'append', path, startLine, lines: [], total }
//          | { kind: 'edit', path, hunks: [{ startLine, old, new }] }
//          | { kind: 'move', from, to }
//          | { kind: 'command', command, note }
//          | { kind: 'url', url }
//          | { kind: 'query', query }
//   question: { text, bold }   bold is the part to emphasise (a file name, a host), or undefined
// The web app renders this data itself. The terminal turns it into the coloured rows below,
// which are exactly what the permission box showed before approvals became data.
import { c, diffLines, truncate, cols } from './ui.js';

const width = () => Math.min(cols() - 2, 76) - 4;

/** The rows of the terminal permission box for a preview. */
export function previewRows(p) {
  if (!p) return [];
  const w = width();
  switch (p.kind) {
    case 'path': return [c.light(p.path)];
    case 'search': return [c.light(`/${truncate(p.pattern, 60)}/ in ${p.path}${p.glob ? ` (${p.glob})` : ''}`)];
    case 'write': {
      const rows = p.lines.slice(0, 12).map((l, i) => c.grey(String(p.startLine + i).padStart(4)) + ' ' + c.green(truncate(l, w - 6)));
      if (p.total > 12) rows.push(c.grey(`     … ${p.total - 12} more lines`));
      return [c.light(p.path), '', ...rows];
    }
    case 'append': {
      const rows = p.lines.slice(0, 8).map((l, i) => c.grey(String(p.startLine + i).padStart(4)) + ' ' + c.green('+ ' + truncate(l, w - 8)));
      if (p.total > 8) rows.push(c.grey(`     … ${p.total - 8} more lines`));
      return [c.light(p.path), '', ...rows];
    }
    case 'edit':
      return [c.light(p.path), '', ...p.hunks.flatMap((h, i) => [...(i ? [''] : []), ...diffLines(h.startLine, h.old, h.new, w)])];
    case 'move': return [c.light(p.from), c.grey('  → ') + c.light(p.to)];
    case 'command': {
      const rows = p.command.split('\n').slice(0, 10).map((l) => c.light(truncate(l, w)));
      if (p.note) rows.push('', c.grey(p.note));
      return rows;
    }
    case 'url': return [c.light(truncate(p.url, w))];
    case 'query': return [c.light(`"${truncate(p.query, 70)}"`)];
    default: return [];
  }
}

/** The question with its subject in bold, as the terminal shows it. */
export function questionText(q) {
  if (typeof q === 'string') return q;
  const at = q.bold ? q.text.lastIndexOf(q.bold) : -1;
  if (at < 0) return q.text;
  return q.text.slice(0, at) + c.bold(q.bold) + q.text.slice(at + q.bold.length);
}
