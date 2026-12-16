// The area under the prompt: a footer (input frame and status line), or, once you type "/",
// live slash-command suggestions that narrow as you type.
//   ↑ ↓   move the selection        Tab    complete the selected command
//   Enter run the selected command  Esc    hide the list
// A "/" later in the message (after a space, or on a later line) lists skills and custom commands:
// Tab or Enter puts "/name " in place, so you can name a skill in the middle of a request.
// Typing "@" anywhere in the line lists the files and folders of the current directory instead:
// Tab or Enter inserts the highlighted one (a folder opens it, so you can keep going down).
// Pastes arrive as one piece (bracketed paste): onPaste decides what goes in the line (dropped files
// and long pastes become chips). Alt+V / Ctrl+V reads the clipboard (onClipboard). Esc twice on an
// empty prompt calls onDoubleEscape.
// It also lets a menu (select.js) take over the keyboard for a while: see `capture`.
import fs from 'node:fs';
import path from 'node:path';
import { c, out, cols, truncate, width } from './ui.js';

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

/** The "/…" word that ends at the cursor (after a space or at the start), or null. */
export const slashAt = (line, cursor) => /(?:^|\s)\/([\w.:-]*)$/.exec(line.slice(0, cursor))?.[1] ?? null;

/**
 * How many screen rows a prompt plus its text takes, and the row the cursor is on (0-based),
 * for a terminal `columns` wide. Readline wraps long input; this is how far it reaches.
 */
export function inputRows(promptWidth, text, cursor, columns) {
  const w = Math.max(1, columns);
  const end = Math.floor((promptWidth + width(text)) / w);
  const at = Math.floor((promptWidth + width(text.slice(0, cursor))) / w);
  return { rows: end + 1, cursorRow: at };
}

/**
 * Attach suggestions to a readline interface.
 *   getItems(): [{ name, args?, desc, kind? }]   (name without the slash)
 *   isActive(): true while the main prompt is waiting for input
 *   footer(): rows to show under the prompt while no suggestions are open
 *   getCwd(): the folder "@" mentions list (default: process.cwd())
 *   isFirstLine(): true on the first line of a message (commands run only from there)
 *   onPaste(text): what to put in the line for a paste (null: the text itself, newlines as spaces)
 *   onClipboard(): Promise of text to insert for Alt+V / Ctrl+V (a chip), or null
 *   onDoubleEscape(): text to submit when Esc is pressed twice on an empty prompt, or null
 * Returns { hide, clear, refresh, capture, takeNewline, insert }:
 *   clear()    remove everything under the prompt (before printing)
 *   refresh()  redraw the footer or suggestions (after a mode change)
 *   capture(h) send every key to h(str, key) instead of readline; capture(null) stops
 *   takeNewline() true once if the line just ended with Shift+Enter (keep reading the message)
 *   insert(text) type text at the cursor
 */
export function attachSuggestions(rl, { getItems, isActive, onShiftTab, footer = () => [], getCwd = () => process.cwd(),
  isFirstLine = () => true, onPaste, onClipboard, onDoubleEscape }) {
  const key = ttyWriteKey(rl);
  if (!key || !process.stdout.isTTY) return { hide() {}, clear() {}, refresh() {}, capture: null, takeNewline: () => false, insert() {} }; // no live area on this Node/terminal
  const original = rl[key].bind(rl);

  // mode: 'slash' (commands), 'inline' (a "/skill" later in the message) or 'file' (an "@"
  // mention); mention is the text typed after the @ or /.
  const state = { items: [], sel: 0, shown: 0, dismissed: null, busy: false, captured: null, mode: 'slash', mention: '', newline: false, modified: null,
    paste: null, pasteCaptured: false, lastEsc: 0, rawPaste: null, rawTimer: null, lastData: 0 };

  /** Rows of the input below the cursor's row (long input wraps over several rows). */
  const rowsBelowCursor = () => {
    try {
      const { rows, cursorRow } = inputRows(width(rl.getPrompt?.() ?? ''), rl.line ?? '', rl.cursor ?? 0, process.stdout.columns || 80);
      return Math.max(0, rows - 1 - cursorRow);
    } catch { return 0; }
  };

  /** Draw rows under the input (below its last wrapped row) and put the cursor back where it was. */
  const drawBelow = (rows) => {
    if (!rows.length) return clear();
    // Make room below the input first (this scrolls if the input reaches the last line).
    const d = rowsBelowCursor();
    const n = rows.length + d;
    const col = rl.getCursorPos().cols + 1;
    out('\n'.repeat(n) + `\x1b[${n}A\x1b[${col}G`);
    // Rows are joined with \r\n, not "next line" (ESC[1E): after a full-width row some terminals
    // treat ESC[1E as a soft wrap and glue the next row onto it. The room made above means no scrolling.
    out('\x1b7' + (d ? `\x1b[${d}B` : '') + '\x1b[1E\x1b[J' + rows.join('\r\n') + '\x1b8');
    state.shown = rows.length;
  };

  const clear = () => {
    // Save cursor, go below the input, clear the rest of the screen, restore.
    if (state.shown) { const d = rowsBelowCursor(); out('\x1b7' + (d ? `\x1b[${d}B` : '') + '\x1b[1E\x1b[J\x1b8'); }
    state.shown = 0;
    state.items = [];
  };

  /** Type text at the cursor without opening suggestions for each character. */
  const insert = (text) => {
    if (!text) return;
    state.busy = true;
    try { for (const ch of text) original(ch, { name: ch, sequence: ch }); } finally { state.busy = false; }
    update();
  };

  /** A finished paste: let onPaste turn files and long text into chips; otherwise type it. */
  const finishPaste = (text) => {
    let put = null;
    try { put = onPaste?.(text) ?? null; } catch { put = null; }
    if (put === null) put = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').replace(/\n/g, ' ');
    insert(put.replace(/[\t\n]/g, ' ').replace(/[\x00-\x1f\x7f]/g, ''));
  };

  // Pastes without bracketed-paste markers. Windows consoles (and some other terminals) don't pass
  // the markers through, so a pasted line break would arrive as Enter and send the message. A line
  // break that comes in the same chunk as other text, or a few ms behind it, can't have been typed:
  // collect the whole burst as one paste instead, and leave sending to a real Enter.
  const finishRawPaste = () => {
    clearTimeout(state.rawTimer);
    state.rawTimer = null;
    const text = (state.rawPaste ?? '').replace(/\r\n?/g, '\n');
    state.rawPaste = null;
    if (state.captured) {
      // A paste while a reply runs: line breaks become new lines in the draft, not "send".
      for (const ch of text) state.captured(ch, ch === '\n' ? { name: 'enter', sequence: '\n' } : { name: ch, sequence: ch });
      return;
    }
    if (isActive()) finishPaste(text);
    else insert(text.replace(/\s+/g, ' ').trim());
  };
  const armRawPaste = () => { clearTimeout(state.rawTimer); state.rawTimer = setTimeout(finishRawPaste, 30); };
  const onData = (d) => {
    const s = typeof d === 'string' ? d : d.toString('utf8');
    const now = Date.now();
    const quick = now - state.lastData < 12;
    state.lastData = now;
    if (state.rawPaste !== null) { state.rawPaste += s; armRawPaste(); return; }
    // Bracketed pastes and escape sequences (arrows, Shift+Enter, Esc) are handled key by key.
    if (state.paste !== null || state.pasteCaptured || s.includes('\x1b')) return;
    if (!/[\r\n]/.test(s)) return;
    if (!/[^\r\n]/.test(s) && !quick) return; // a lone Enter: typed
    state.rawPaste = s;
    armRawPaste();
  };
  // Runs before readline's own listener, so the keys of this chunk are already marked as a paste.
  rl.input?.prependListener?.('data', onData);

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
    const label = (it) => '/' + it.name + (it.args && state.mode === 'slash' ? ' ' + it.args : '');
    const nameW = Math.min(30, Math.max(...view.map((it) => label(it).length)) + 2);

    const rows = view.map((it, k) => {
      const selected = start + k === state.sel;
      const tag = it.kind && it.kind !== 'builtin' ? c.grey(` (${it.kind})`) : '';
      const descW = Math.max(10, width - nameW - 8 - (it.kind && it.kind !== 'builtin' ? it.kind.length + 3 : 0));
      const name = '/' + it.name;
      const args = it.args && state.mode === 'slash' ? ' ' + it.args : '';
      const pad = ' '.repeat(Math.max(1, nameW - label(it).length));
      return selected
        ? c.accent('❯ ') + c.bold(c.accent(name)) + c.light(args) + pad + truncate(it.desc || '', descW) + tag
        : '  ' + c.light(name) + c.grey(args) + pad + c.grey(truncate(it.desc || '', descW)) + tag;
    });
    const more = total > MAX_ROWS ? ` · ${state.sel + 1}/${total}` : '';
    rows.push(c.grey(state.mode === 'inline' ? `  ↑↓ select · Tab/Enter insert · Esc close${more}` : `  ↑↓ select · Tab complete · Enter run · Esc close${more}`));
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
    if (!isActive() || lineText === state.dismissed) return hide();
    // "/command" alone on the first line: every command, Enter runs it.
    if (isFirstLine() && lineText.startsWith('/') && !/\s/.test(lineText)) {
      state.dismissed = null;
      const items = rankSuggestions(getItems(), lineText.slice(1));
      if (!items.length) return hide();
      state.items = items;
      state.sel = 0; // typing always highlights the best match
      return render();
    }
    // "/" later in the message: skills and custom commands, inserted where you are typing.
    const q = slashAt(lineText, rl.cursor);
    if (q === null) return hide();
    const items = rankSuggestions(getItems().filter((it) => it.kind && it.kind !== 'builtin'), q);
    if (!items.length) return hide();
    state.dismissed = null;
    state.mode = 'inline';
    state.mention = q;
    state.items = items;
    state.sel = 0;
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
    // Part of an unmarked paste: its text is taken from the raw input when the burst ends.
    if (state.rawPaste !== null) return;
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
    // Bracketed paste: collect everything between the markers, then handle it as one piece.
    if (k?.name === 'paste-start') {
      if (state.captured) state.pasteCaptured = true;
      else state.paste = '';
      return;
    }
    if (k?.name === 'paste-end') {
      state.pasteCaptured = false;
      if (state.paste !== null) { const t = state.paste; state.paste = null; if (isActive()) finishPaste(t); else insert(t.replace(/\s+/g, ' ')); }
      return;
    }
    if (state.paste !== null) {
      state.paste += k?.name === 'return' || k?.name === 'enter' ? '\n' : k?.name === 'tab' ? '\t' : (s ?? '');
      return;
    }
    if (state.captured) {
      // A paste while a reply runs: its line breaks become new lines in the draft, not "send".
      if (state.pasteCaptured && (k?.name === 'return' || k?.name === 'enter')) { state.captured('\n', { name: 'enter', sequence: '\n' }); return; }
      state.captured(s, k);
      return;
    }
    // Alt+V (and Ctrl+V where the terminal passes it through): attach what the clipboard holds.
    if (onClipboard && isActive() && k?.name === 'v' && (k.meta || k.ctrl) && !k.shift) {
      Promise.resolve(onClipboard()).then((text) => { if (text && isActive()) insert(text); }, () => {});
      return;
    }
    // Esc twice on an empty prompt (no list open).
    if (k?.name === 'escape' && onDoubleEscape && isActive() && !rl.line && !(state.items.length && state.shown)) {
      const now = Date.now();
      // Two quick presses can also arrive as one key ("ESC ESC", reported as meta+escape).
      if (k.meta || now - state.lastEsc < 700) {
        state.lastEsc = 0;
        const text = onDoubleEscape();
        if (text) { clear(); setLine(text); original('\r', { name: 'return', sequence: '\r' }); }
      } else state.lastEsc = now;
      return;
    }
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
      if (state.mode === 'inline' && (name === 'tab' || name === 'return' || name === 'enter')) {
        insertMention(state.items[state.sel].name + ' ');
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
    insert,
  };
}
