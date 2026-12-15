// Live slash-command suggestions under the prompt.
// Type "/" and a list of commands appears below the input and narrows as you type.
//   ↑ ↓   move the selection        Tab    complete the selected command
//   Enter run the selected command  Esc    hide the list
import { c, out, cols, truncate } from './ui.js';

const MAX_ROWS = 8;

/** Readline's internal per-key handler (a Symbol in Node 20+, `_ttyWrite` in older versions). */
function ttyWriteKey(rl) {
  for (let p = rl; p; p = Object.getPrototypeOf(p)) {
    const sym = Object.getOwnPropertySymbols(p).find((s) => s.description === '_ttyWrite');
    if (sym) return sym;
  }
  return typeof rl._ttyWrite === 'function' ? '_ttyWrite' : null;
}

/** Best matches first: name starts with the query, then name contains it, then description does. */
export function rankSuggestions(items, query) {
  const q = query.toLowerCase();
  const scored = [];
  items.forEach((it, i) => {
    const name = it.name.toLowerCase();
    // Descriptions are only searched from 3 letters on, so "/m" doesn't match every description containing an m.
    const score = !q || name.startsWith(q) ? 0 : name.includes(q) ? 1 : q.length >= 3 && it.desc?.toLowerCase().includes(q) ? 2 : -1;
    if (score >= 0) scored.push({ it, score, i });
  });
  scored.sort((a, b) => a.score - b.score || a.i - b.i);
  return scored.map((s) => s.it);
}

/**
 * Attach suggestions to a readline interface.
 *   getItems(): [{ name, args?, desc, kind? }]   (name without the slash)
 *   isActive(): true while the main prompt is waiting for input
 * Returns { hide } so callers can clear the list before printing.
 */
export function attachSuggestions(rl, { getItems, isActive, onShiftTab }) {
  const key = ttyWriteKey(rl);
  if (!key || !process.stdout.isTTY) return { hide() {} }; // no live list on this Node/terminal; Tab still works
  const original = rl[key].bind(rl);

  const state = { items: [], sel: 0, shown: 0, dismissed: null, busy: false };

  const hide = () => {
    if (state.shown) out('\x1b7\x1b[1E\x1b[J\x1b8'); // save cursor, go below, clear the rest of the screen, restore
    state.shown = 0;
    state.items = [];
  };

  const render = () => {
    const total = state.items.length;
    const start = Math.min(Math.max(0, state.sel - MAX_ROWS + 1), Math.max(0, total - MAX_ROWS));
    const view = state.items.slice(start, start + MAX_ROWS);
    const width = cols();
    const label = (it) => '/' + it.name + (it.args ? ' ' + it.args : '');
    const nameW = Math.min(30, Math.max(...view.map((it) => label(it).length)) + 2);

    const rows = view.map((it, k) => {
      const selected = start + k === state.sel;
      const tag = it.kind && it.kind !== 'builtin' ? c.grey(` (${it.kind})`) : '';
      const descW = Math.max(10, width - nameW - 8 - (it.kind && it.kind !== 'builtin' ? it.kind.length + 3 : 0));
      const name = '/' + it.name;
      const args = it.args ? ' ' + it.args : '';
      const pad = ' '.repeat(Math.max(1, nameW - label(it).length));
      return selected
        ? c.accent('❯ ') + c.bold(c.accent(name)) + c.light(args) + pad + truncate(it.desc || '', descW) + tag
        : '  ' + c.light(name) + c.grey(args) + pad + c.grey(truncate(it.desc || '', descW)) + tag;
    });
    const more = total > MAX_ROWS ? ` · ${state.sel + 1}/${total}` : '';
    rows.push(c.grey(`  ↑↓ select · Tab complete · Enter run · Esc close${more}`));

    // Make room below the prompt first (this scrolls if the prompt is on the last line),
    // then draw the rows and put the cursor back where it was.
    const n = rows.length;
    const col = rl.getCursorPos().cols + 1;
    out('\n'.repeat(n) + `\x1b[${n}A\x1b[${col}G`);
    out('\x1b7\x1b[1E\x1b[J' + rows.join('\x1b[1E') + '\x1b8');
    state.shown = n;
  };

  const update = () => {
    if (state.busy) return;
    const lineText = rl.line;
    if (!isActive() || !lineText.startsWith('/') || /\s/.test(lineText) || lineText === state.dismissed) return hide();
    state.dismissed = null;
    const items = rankSuggestions(getItems(), lineText.slice(1));
    if (!items.length) return hide();
    state.items = items;
    state.sel = 0; // typing always highlights the best match
    render();
  };

  /** Replace the input line without triggering another suggestion update. */
  const setLine = (text) => {
    state.busy = true;
    try {
      original(null, { ctrl: true, name: 'e' }); // end of line
      original(null, { ctrl: true, name: 'u' }); // delete to start
      for (const ch of text) original(ch, { name: ch, sequence: ch });
    } finally { state.busy = false; }
  };

  rl[key] = (s, k) => {
    if (k?.name === 'tab' && k.shift && onShiftTab && isActive()) { hide(); onShiftTab(); return; }
    if (state.items.length && state.shown && isActive()) {
      const name = k?.name;
      if (name === 'up' || name === 'down') {
        const n = state.items.length;
        state.sel = (state.sel + (name === 'up' ? -1 : 1) + n) % n;
        render();
        return;
      }
      if (name === 'escape') {
        state.dismissed = rl.line;
        hide();
        return;
      }
      if (name === 'tab' || name === 'return' || name === 'enter') {
        const it = state.items[state.sel];
        hide();
        // Commands with a required argument (<…>) wait for you to type it; Enter on the rest runs them.
        const needsArg = /^</.test(it.args || '');
        if (name === 'tab' || needsArg) { setLine('/' + it.name + ' '); return; }
        setLine('/' + it.name);
        original(s, k); // submit
        return;
      }
    }
    original(s, k);
    update();
  };

  return { hide };
}
