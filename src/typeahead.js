// Typing while a reply is running. Keys go to a small draft editor instead of readline, and what
// you type is drawn in the live area under the output (see setLive in ui.js):
//   Enter            queue the message (queued messages are sent when the reply finishes)
//   Shift+Enter      new line (also Alt+Enter, Ctrl+J, or "\" then Enter)
//   /btw <question>  ask a side question now, without waiting (see btw.js)
//   Backspace        on an empty draft, takes the last queued message back to edit it
//   Ctrl+U           clear the draft          Ctrl+C   clear the draft, or interrupt if it's empty
//   "/"              lists commands (at the start) or skills (later in the draft); ↑ ↓ select, Tab inserts
// Esc is left to the global handler in cli.js, which interrupts the reply.
import { c, setLive, termCols } from './ui.js';
import { isNewlineKey, rankSuggestions, slashAt } from './suggest.js';

const DRAFT_ROWS = 4;
const ASIDE_ROWS = 6;
const SUGGEST_ROWS = 5;

/** Cut plain text to n columns. */
const fit = (s, n) => { const a = [...s]; return a.length > n ? a.slice(0, Math.max(0, n - 1)).join('') + '…' : s; };

/** Wrap plain text to rows of at most w columns. */
export function wrap(text, w) {
  const rows = [];
  for (const para of String(text).split('\n')) {
    const a = [...para];
    if (!a.length) { rows.push(''); continue; }
    for (let i = 0; i < a.length; i += w) rows.push(a.slice(i, i + w).join(''));
  }
  return rows;
}

/**
 * capture(handler | null): take keys from readline (suggest.js).
 * onInterrupt(): Ctrl+C on an empty draft.   onBtw(question): "/btw question" was entered.
 */
export function createTypeahead({ capture, onInterrupt, onBtw, getItems = () => [] }) {
  const st = { draft: '', queue: [], aside: null, active: false, suspended: false, note: '', sel: 0 };

  /** The "/" suggestions for the draft: { query, items } or null. */
  const suggestions = () => {
    const last = st.draft.split('\n').at(-1);
    const whole = !st.draft.includes('\n') && /^\/[\w.:-]*$/.test(st.draft);
    const q = whole ? st.draft.slice(1) : slashAt(last, last.length);
    if (q === null) return null;
    let items = getItems();
    if (!whole) items = items.filter((it) => it.kind && it.kind !== 'builtin');
    items = rankSuggestions(items, q);
    return items.length ? { query: q, items } : null;
  };

  const rows = () => {
    const w = termCols() - 1;
    const out = [];
    const a = st.aside;
    if (a) {
      out.push(c.accent('  ✻ btw ') + c.light(fit(a.question, w - 8)));
      const body = a.error ? [a.error] : a.text ? wrap(a.text.trim(), w - 4) : [a.done ? '(no answer)' : 'thinking…'];
      const shown = body.slice(-ASIDE_ROWS);
      if (body.length > shown.length) out.push(c.grey('    …'));
      for (const r of shown) out.push((a.error ? c.red : c.grey)('    ' + fit(r, w - 4)));
    }
    for (const q of st.queue) {
      const [first, ...more] = q.split('\n');
      const extra = more.length ? ` (+${more.length} line${more.length === 1 ? '' : 's'})` : '';
      out.push(c.grey('  ⧗ ') + c.light(fit(first, w - 14 - extra.length)) + c.grey(extra + '  queued'));
    }
    if (st.draft || st.queue.length || st.note) {
      const lines = st.draft.split('\n');
      const start = Math.max(0, lines.length - DRAFT_ROWS);
      lines.slice(start).forEach((l, i) => {
        const head = start + i === 0 ? c.accent('❯ ') : c.grey('… ');
        const last = start + i === lines.length - 1;
        out.push(head + c.light(fit(l, w - 3)) + (last ? c.accent('▌') : ''));
      });
      const sug = suggestions();
      if (sug) {
        const sel = Math.min(st.sel, sug.items.length - 1);
        const start = Math.min(Math.max(0, sel - SUGGEST_ROWS + 1), Math.max(0, sug.items.length - SUGGEST_ROWS));
        sug.items.slice(start, start + SUGGEST_ROWS).forEach((it, i) => {
          const on = start + i === sel;
          const name = fit('/' + it.name, 28).padEnd(30);
          out.push((on ? c.accent('  ❯ ' + name) : c.light('    ' + name)) + c.grey(fit(it.desc || '', Math.max(10, w - 36))));
        });
        out.push(c.grey(fit('  ↑↓ select · tab insert', w)));
        return out;
      }
      out.push(c.grey(fit(st.note || '  enter to queue · shift+enter new line · /btw <question> to ask on the side · ⌫ edits the last queued · esc interrupts', w)));
    }
    return out;
  };

  const draw = () => { if (st.active && !st.suspended) setLive(rows()); };

  const submit = () => {
    const t = st.draft.trim();
    st.draft = '';
    if (!t) return;
    const m = /^\/btw(?:\s+([^]*))?$/i.exec(t);
    if (m) {
      const q = (m[1] ?? '').trim();
      if (!q) { st.note = '  Usage: /btw <question>'; return; }
      onBtw?.(q);
      return;
    }
    st.queue.push(t);
  };

  const handle = (s, k = {}) => {
    st.note = '';
    const sug = (k.name === 'up' || k.name === 'down' || k.name === 'tab') ? suggestions() : null;
    if (sug && (k.name === 'up' || k.name === 'down')) {
      const n = sug.items.length;
      st.sel = (Math.min(st.sel, n - 1) + (k.name === 'up' ? -1 : 1) + n) % n;
      draw();
      return;
    }
    if (sug && k.name === 'tab') {
      const it = sug.items[Math.min(st.sel, sug.items.length - 1)];
      st.draft = st.draft.slice(0, st.draft.length - sug.query.length) + it.name + ' ';
      st.sel = 0;
      draw();
      return;
    }
    if (s && !k.ctrl && !k.meta) st.sel = 0; // typing narrows the list: highlight the best match again
    if (isNewlineKey(s, k)) st.draft += '\n';
    else if (k.name === 'return' || k.name === 'enter') {
      if (st.draft.endsWith('\\')) st.draft = st.draft.slice(0, -1) + '\n';
      else submit();
    } else if (k.name === 'backspace') {
      if (st.draft) st.draft = [...st.draft].slice(0, -1).join('');
      else if (st.queue.length) st.draft = st.queue.pop();
    } else if (k.ctrl && k.name === 'c') {
      if (st.draft) st.draft = '';
      else { onInterrupt?.(); return; }
    } else if (k.ctrl && k.name === 'u') st.draft = '';
    else if (s && !k.ctrl && !k.meta && !/[\x00-\x1f\x7f]/.test(s)) st.draft += s;
    else return; // Esc, arrows, Tab…: nothing to do here
    draw();
  };

  return {
    /** Start taking keys (a reply began). */
    start() { st.active = true; st.suspended = false; capture(handle); draw(); },
    /** Stop taking keys and remove the rows (the reply ended). The draft and queue are kept. */
    stop() { st.active = false; st.suspended = false; capture(null); setLive([]); },
    /** Give the keyboard to a question or menu for a while. */
    suspend() { if (!st.active) return; st.suspended = true; capture(null); setLive([]); },
    resume() { if (!st.active || !st.suspended) return; st.suspended = false; capture(handle); draw(); },
    /** The side question shown in the rows: { question, text, done, error } or null. */
    setAside(a) { st.aside = a; draw(); },
    get aside() { return st.aside; },
    get queue() { return st.queue; },
    takeQueue() { const q = st.queue; st.queue = []; draw(); return q; },
    takeDraft() { const d = st.draft; st.draft = ''; return d; },
    /** For tests: what would be drawn. */
    rows,
    handle,
  };
}
