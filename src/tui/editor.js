// The input editor for full-screen mode: multi-line text with a cursor and history.
//   Enter sends · Shift+Enter, Alt+Enter, Ctrl+J or "\" before Enter start a new line
//   ← → Home End Ctrl+A Ctrl+E move · ↑ ↓ move between lines, or through history on the first/last line
//   Backspace Delete Ctrl+U (to line start) Ctrl+K (to line end) Ctrl+W (word) edit

export class Editor {
  constructor() {
    this.text = '';
    this.cursor = 0;
    this.history = [];
    this.hIndex = -1;  // -1: not browsing history
    this.draft = '';   // what was typed before browsing history
  }

  set(text) { this.text = text; this.cursor = text.length; this.hIndex = -1; }
  clear() { this.set(''); }

  insert(s) {
    this.text = this.text.slice(0, this.cursor) + s + this.text.slice(this.cursor);
    this.cursor += s.length;
    this.hIndex = -1;
  }

  lineStart(at = this.cursor) { return this.text.lastIndexOf('\n', at - 1) + 1; }
  lineEnd(at = this.cursor) { const n = this.text.indexOf('\n', at); return n === -1 ? this.text.length : n; }

  /** Put the message in history (the newest last; no repeats in a row). */
  remember(text) {
    if (text.trim() && this.history[this.history.length - 1] !== text) this.history.push(text);
    if (this.history.length > 200) this.history.shift();
  }

  browse(dir) {
    if (!this.history.length) return;
    if (this.hIndex === -1) { if (dir > 0) return; this.draft = this.text; this.hIndex = this.history.length; }
    const i = this.hIndex + dir;
    if (i < 0) return;
    if (i >= this.history.length) { this.hIndex = -1; this.text = this.draft; this.cursor = this.text.length; return; }
    this.hIndex = i;
    this.text = this.history[i];
    this.cursor = this.text.length;
  }

  /**
   * Handle a key event. Returns 'submit' when Enter sends the text, true when the key was used,
   * false when it wasn't (the app may use it).
   */
  key(k) {
    const t = this.text, at = this.cursor;
    if (k.name === 'return' && !k.meta && !k.shift) {
      if (t[at - 1] === '\\' && at === t.length) { this.text = t.slice(0, -1) + '\n'; return true; }
      return 'submit';
    }
    if (k.name === 'enter' || (k.name === 'return' && (k.meta || k.shift)) || (k.ctrl && k.name === 'j')) { this.insert('\n'); return true; }
    if (k.ch && !k.ctrl && !k.meta) { this.insert(k.ch); return true; }
    if (k.name === 'space' && !k.ctrl) { this.insert(' '); return true; }
    const name = k.ctrl ? `C-${k.name}` : k.meta ? `M-${k.name}` : k.name;
    switch (name) {
      case 'backspace':
        if (at > 0) { const n = t.codePointAt(at - 2) > 0xffff ? 2 : 1; this.text = t.slice(0, at - n) + t.slice(at); this.cursor -= n; }
        return true;
      case 'M-backspace': case 'C-w': case 'C-backspace': {
        const m = /\S*\s*$/.exec(t.slice(0, at));
        const from = at - (m?.[0].length || 1);
        this.text = t.slice(0, Math.max(0, from)) + t.slice(at);
        this.cursor = Math.max(0, from);
        return true;
      }
      case 'delete': case 'C-d':
        if (at < t.length) this.text = t.slice(0, at) + t.slice(at + 1);
        return true;
      case 'left': case 'C-b': this.cursor = Math.max(0, at - 1); return true;
      case 'right': case 'C-f': this.cursor = Math.min(t.length, at + 1); return true;
      case 'C-left': case 'M-left': case 'M-b': { const m = /\S+\s*$/.exec(t.slice(0, at)); this.cursor = at - (m?.[0].length ?? 1); if (this.cursor < 0) this.cursor = 0; return true; }
      case 'C-right': case 'M-right': case 'M-f': { const m = /^\s*\S+/.exec(t.slice(at)); this.cursor = at + (m?.[0].length ?? 1); if (this.cursor > t.length) this.cursor = t.length; return true; }
      case 'home': case 'C-a': this.cursor = this.lineStart(); return true;
      case 'end': case 'C-e': this.cursor = this.lineEnd(); return true;
      case 'C-u': { const s = this.lineStart(); this.text = t.slice(0, s) + t.slice(at); this.cursor = s; return true; }
      case 'C-k': { const e = this.lineEnd(); this.text = t.slice(0, at) + t.slice(e === at && e < t.length ? e + 1 : e); return true; }
      case 'up': {
        const s = this.lineStart();
        if (s === 0) { this.browse(-1); return true; }
        const ps = this.lineStart(s - 1);
        this.cursor = Math.min(ps + (at - s), s - 1);
        return true;
      }
      case 'down': {
        const e = this.lineEnd();
        if (e === t.length) { this.browse(1); return true; }
        const s = this.lineStart(), ns = e + 1;
        this.cursor = Math.min(ns + (at - s), this.lineEnd(ns));
        return true;
      }
      default: return false;
    }
  }

  /**
   * The text wrapped to `width` columns: { rows: [string], cursorRow, cursorCol }.
   * Long lines wrap at the column limit; "\n" starts a new row.
   */
  layout(width) {
    const rows = [];
    let cursorRow = 0, cursorCol = 0;
    const lines = this.text.split('\n');
    let offset = 0;
    for (const l of lines) {
      const chars = [...l];
      let i = 0;
      do {
        const part = chars.slice(i, i + width);
        const start = offset + chars.slice(0, i).join('').length;
        const end = start + part.join('').length;
        const last = i + width >= chars.length;
        if (this.cursor >= start && (this.cursor < end || (this.cursor === end && last))) {
          cursorRow = rows.length;
          cursorCol = [...this.text.slice(start, this.cursor)].length;
        }
        rows.push(part.join(''));
        i += width;
      } while (i < chars.length);
      offset += l.length + 1;
    }
    return { rows, cursorRow, cursorCol };
  }
}
