// The area under the prompt: a footer (input frame and status line), or, once you type "/",
// live slash-command suggestions that narrow as you type.
//   ↑ ↓   move the selection        Tab    complete the selected command
//   Enter run the selected command  Esc    hide the list
// Typing "@" anywhere in the line lists the files and folders of the current directory instead:
// Tab or Enter inserts the highlighted one (a folder opens it, so you can keep going down).
// It also lets a menu (select.js) take over the keyboard for a while: see `capture`.
import fs from 'node:fs';
import path from 'node:path';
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

const SKIP_DIRS = new Set(['.git']);

/**
 * Files and folders for an "@" mention. query is what follows the "@", e.g. "" (the current
 * directory), "sr" (names starting with or containing "sr"), or "src/ap" (inside src).
 * Returns [{ name: 'src/api.js', dir: false }] with folders first, paths relative to cwd using "/".
 */
export function fileSuggestions(cwd, query) {
  const q = query.replace(/\\/g, '/');
  const slash = q.lastIndexOf('/');
  const sub = slash >= 0 ? q.slice(0, slash + 1) : '';
  const part = (slash >= 0 ? q.slice(slash + 1) : q).toLowerCase();
  const dir = path.resolve(cwd, sub || '.');
  const rel = path.relative(cwd, dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return []; // stay inside the project
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const scored = [];
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const n = e.name.toLowerCase();
    const score = !part || n.startsWith(part) ? 0 : n.includes(part) ? 1 : -1;
    if (score < 0) continue;
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) { try { isDir = fs.statSync(path.join(dir, e.name)).isDirectory(); } catch { /* broken link */ } }
    scored.push({ name: sub + e.name + (isDir ? '/' : ''), dir: isDir, score });
  }
  scored.sort((a, b) => a.score - b.score || (b.dir - a.dir) || a.name.localeCompare(b.name));
  return scored.map(({ name, dir: d }) => ({ name, dir: d }));
}

/**
 * Keys that start a new line instead of sending: Shift+Enter where the terminal reports it
 * (CSI u "ESC[13;2u", xterm modifyOtherKeys "ESC[27;2;13~"), Alt/Option+Enter ("ESC CR"),
 * and Ctrl+J (a bare line feed; Enter itself sends a carriage return).
 */
export function isNewlineKey(s, k = {}) {
  const seq = k.sequence ?? s ?? '';
  if (seq === '\x1b[13;2u' || seq === '\x1b[27;2;13~' || seq === '\x1b\r' || seq === '\x1b\n') return true;
  if (k.name === 'return' && (k.shift || k.meta)) return true;
  return k.name === 'enter' && seq === '\n' && !k.ctrl && !k.meta;
}

/** The "@…" word that ends at the cursor, or null. */
const mentionAt = (line, cursor) => /(?:^|\s)@([^\s@]*)$/.exec(line.slice(0, cursor))?.[1] ?? null;

/**
 * Attach suggestions to a readline interface.
 *   getItems(): [{ name, args?, desc, kind? }]   (name without the slash)
 *   isActive(): true while the main prompt is waiting for input
 *   footer(): rows to show under the prompt while no suggestions are open
 *   getCwd(): the folder "@" mentions list (default: process.cwd())
 * Returns { hide, clear, refresh, capture, takeNewline }:
 *   clear()    remove everything under the prompt (before printing)
 *   refresh()  redraw the footer or suggestions (after a mode change)
 *   capture(h) send every key to h(str, key) instead of readline; capture(null) stops
 *   takeNewline() true once if the line just ended with Shift+Enter (keep reading the message)
 */
export function attachSuggestions(rl, { getItems, isActive, onShiftTab, footer = () => [], getCwd = () => process.cwd() }) {
  const key = ttyWriteKey(rl);
  if (!key || !process.stdout.isTTY) return { hide() {}, clear() {}, refresh() {}, capture: null, takeNewline: () => false }; // no live area on this Node/terminal
  const original = rl[key].bind(rl);

  // mode: 'slash' (commands) or 'file' (an "@" mention; mention is the text typed after the @).
  const state = { items: [], sel: 0, shown: 0, dismissed: null, busy: false, captured: null, mode: 'slash', mention: '', newline: false, modified: null };

  /** Draw rows under the prompt line and put the cursor back where it was. */
  const drawBelow = (rows) => {
    if (!rows.length) return clear();
    // Make room below the prompt first (this scrolls if the prompt is on the last line).
    const n = rows.length;
    const col = rl.getCursorPos().cols + 1;
    out('\n'.repeat(n) + `\x1b[${n}A\x1b[${col}G`);
    // Rows are joined with \r\n, not "next line" (ESC[1E): after a full-width row some terminals
    // treat ESC[1E as a soft wrap and glue the next row onto it. The room made above means no scrolling.
    out('\x1b7\x1b[1E\x1b[J' + rows.join('\r\n') + '\x1b8');
    state.shown = n;
  };

  const clear = () => {
    if (state.shown) out('\x1b7\x1b[1E\x1b[J\x1b8'); // save cursor, go below, clear the rest of the screen, restore
    state.shown = 0;
    state.items = [];
  };

  /** Close the suggestion list: back to the footer at the prompt, nothing elsewhere. */
  const hide = () => {
    state.items = [];
    if (isActive()) drawBelow(footer());
    else clear();
  };

  const render = () => {
    const total = state.items.length;
    const start = Math.min(Math.max(0, state.sel - MAX_ROWS + 1), Math.max(0, total - MAX_ROWS));
    const view = state.items.slice(start, start + MAX_ROWS);
    const width = cols();
    if (state.mode === 'file') return renderFiles(view, start, total, width);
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
    drawBelow([c.grey('─'.repeat(width)), ...rows]);
  };

  /** The "@" list: folders marked with a trailing "/", files plain. */
  const renderFiles = (view, start, total, width) => {
    const rows = view.map((it, k) => {
      const label = truncate('@' + it.name, width - 14);
      const tag = it.dir ? c.grey('  folder') : '';
      return start + k === state.sel ? c.accent('❯ ') + c.bold(c.accent(label)) + tag : '  ' + c.light(label) + tag;
    });
    const more = total > MAX_ROWS ? ` · ${state.sel + 1}/${total}` : '';
    rows.push(c.grey(`  ↑↓ select · Tab/Enter insert (a folder opens it) · Esc close${more}`));
    drawBelow([c.grey('─'.repeat(width)), ...rows]);
  };

  /** Show the files and folders for an "@" mention at the cursor. Returns false if there isn't one. */
  const updateFiles = () => {
    const q = mentionAt(rl.line, rl.cursor);
    if (q === null) return false;
    if (rl.line === state.dismissed) { hide(); return true; }
    state.dismissed = null;
    let items = [];
    try { items = fileSuggestions(getCwd(), q); } catch { /* unreadable folder */ }
    if (!items.length) { hide(); return true; }
    state.mode = 'file';
    state.mention = q;
    state.items = items;
    state.sel = 0;
    render();
    return true;
  };

  /** Replace the "@…" word before the cursor with "@" + name, keeping the rest of the line. */
  const insertMention = (name) => {
    state.busy = true;
    try {
      for (let i = 0; i < state.mention.length; i++) original(null, { name: 'backspace' });
      for (const ch of name) original(ch, { name: ch, sequence: ch });
    } finally { state.busy = false; }
  };

  const update = () => {
    if (state.busy) return;
    const lineText = rl.line;
    if (isActive() && updateFiles()) return;
    state.mode = 'slash';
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
    // xterm's modifyOtherKeys sends Shift+Enter as ESC[27;2;13~, which readline splits into
    // "ESC[27;2;", "1", "3", "~". Put it back together; drop other keys sent that way.
    if (state.modified !== null) {
      if (/^\d$/.test(s ?? '')) { state.modified += s; return; }
      const code = state.modified;
      state.modified = null;
      if (s === '~') {
        if (code !== '13') return;
        s = '\x1b[27;2;13~';
        k = { sequence: s };
      }
    }
    if (/^\x1b\[27;\d+;$/.test(k?.sequence ?? '')) { state.modified = ''; return; }
    if (state.captured) { state.captured(s, k); return; }
    if (k?.name === 'tab' && k.shift && onShiftTab && isActive()) { onShiftTab(); update(); return; }
    // Shift+Enter (and the other new-line keys): end this line and keep writing the same message.
    if (isNewlineKey(s, k) && rl.line !== undefined) {
      state.newline = true;
      state.items = [];
      clear();
      original('\r', { name: 'return', sequence: '\r' });
      return;
    }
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
      if (state.mode === 'file' && (name === 'tab' || name === 'return' || name === 'enter')) {
        const it = state.items[state.sel];
        // A folder: insert "@dir/" and list what's inside. A file: insert "@file " and close the list.
        insertMention(it.dir ? it.name : it.name + ' ');
        if (it.dir) update(); else hide();
        return;
      }
      if (name === 'tab' || name === 'return' || name === 'enter') {
        const it = state.items[state.sel];
        const needsArg = /^</.test(it.args || '');
        if (name === 'tab' || needsArg) hide(); else clear();
        // Commands with a required argument (<…>) wait for you to type it; Enter on the rest runs them.
        if (name === 'tab' || needsArg) { setLine('/' + it.name + ' '); update(); return; }
        setLine('/' + it.name);
        original(s, k); // submit
        return;
      }
    }
    // Enter: clear the footer first, so the transcript doesn't keep a stray status line.
    if ((k?.name === 'return' || k?.name === 'enter') && isActive()) { clear(); original(s, k); return; }
    original(s, k);
    update();
  };

  // Readline redraws the line on resize, which wipes the area under it: draw it again.
  process.stdout.on('resize', () => setTimeout(() => { if (isActive() && !state.captured) update(); }, 0));

  return {
    hide,
    clear,
    refresh: () => { if (isActive()) update(); },
    capture: (handler) => { state.captured = handler; },
    takeNewline: () => { const n = state.newline; state.newline = false; return n; },
  };
}
