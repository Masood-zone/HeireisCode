// An in-memory terminal for the transcript in full-screen mode. Everything the renderers write
// through out() lands here: text, newlines, colours (SGR) and the few cursor moves they use
// (\r, ESC[nA/B/G, ESC[K, ESC[2K, ESC[J, ESC 7/8). The app then draws any slice of it.
// Each line is an array of cells { ch, st } where st is the cell's style as an SGR string.

const ESC = '\x1b';

/** Style state → the SGR codes that set it from a reset ('' for the default style). */
function sgrOf(s) {
  const p = [];
  if (s.b) p.push('1');
  if (s.d) p.push('2');
  if (s.i) p.push('3');
  if (s.fg) p.push(s.fg);
  if (s.bg) p.push(s.bg);
  return p.length ? `${ESC}[${p.join(';')}m` : '';
}

export class Transcript {
  constructor(width = 80) {
    this.width = width;
    this.lines = [[]];
    this.row = 0;
    this.col = 0;
    this.style = {};
    this.st = '';
    this.saved = null;
    this.pending = ''; // an escape sequence cut off at the end of a write
    this.version = 0;  // bumped on every change, so the app knows when to redraw
  }

  setWidth(w) { this.width = Math.max(10, w); }

  line(n) {
    while (this.lines.length <= n) this.lines.push([]);
    return this.lines[n];
  }

  put(ch) {
    if (this.col >= this.width) {
      if (this.clip) return; // a screen frame: text past the edge is dropped
      this.row++; this.col = 0; // wrap, like a terminal
    }
    const l = this.line(this.row);
    while (l.length < this.col) l.push({ ch: ' ', st: '' });
    l[this.col] = { ch, st: this.st };
    this.col++;
  }

  sgr(params) {
    const p = params === '' ? [0] : params.split(';').map(Number);
    const s = this.style;
    for (let i = 0; i < p.length; i++) {
      const n = p[i];
      if (n === 0) { for (const k of Object.keys(s)) delete s[k]; }
      else if (n === 1) s.b = 1;
      else if (n === 2) s.d = 1;
      else if (n === 3) s.i = 1;
      else if (n === 22) { delete s.b; delete s.d; }
      else if (n === 23) delete s.i;
      else if (n === 39) delete s.fg;
      else if (n === 49) delete s.bg;
      else if ((n === 38 || n === 48) && p[i + 1] === 2) {
        s[n === 38 ? 'fg' : 'bg'] = `${n};2;${p[i + 2]};${p[i + 3]};${p[i + 4]}`;
        i += 4;
      } else if ((n === 38 || n === 48) && p[i + 1] === 5) {
        s[n === 38 ? 'fg' : 'bg'] = `${n};5;${p[i + 2]}`;
        i += 2;
      } else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) s.fg = String(n);
      else if ((n >= 40 && n <= 47) || (n >= 100 && n <= 107)) s.bg = String(n);
    }
    this.st = sgrOf(s);
  }

  csi(params, final) {
    const n = Math.max(1, parseInt(params, 10) || 1);
    switch (final) {
      case 'm': if (!params.startsWith('>')) this.sgr(params); break;
      case 'A': this.row = Math.max(0, this.row - n); break;
      case 'B': this.row += n; this.line(this.row); break;
      case 'C': this.col += n; break;
      case 'D': this.col = Math.max(0, this.col - n); break;
      case 'E': this.row += n; this.col = 0; this.line(this.row); break;
      case 'G': this.col = n - 1; break;
      case 'H': case 'f': { // absolute position (used when replaying a screen in tests)
        const [r, cl] = params.split(';');
        this.row = Math.max(0, (parseInt(r, 10) || 1) - 1);
        this.col = Math.max(0, (parseInt(cl, 10) || 1) - 1);
        this.line(this.row);
        break;
      }
      case 'K': {
        const l = this.line(this.row);
        if (params === '2') l.length = 0;
        else if (params === '1') for (let i = 0; i < Math.min(this.col, l.length); i++) l[i] = { ch: ' ', st: '' };
        else l.length = Math.min(l.length, this.col);
        break;
      }
      case 'J': {
        const l = this.line(this.row);
        if (params === '2') { this.lines = [[]]; this.row = 0; this.col = 0; break; }
        l.length = Math.min(l.length, this.col);
        this.lines.length = this.row + 1;
        break;
      }
      default: break; // cursor shape, modes, … mean nothing here
    }
  }

  write(s) {
    s = this.pending + String(s);
    this.pending = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === ESC) {
        const next = s[i + 1];
        if (next === undefined) { this.pending = s.slice(i); break; }
        if (next === '[') {
          let j = i + 2;
          while (j < s.length && !/[@-~]/.test(s[j])) j++;
          if (j >= s.length) { this.pending = s.slice(i); break; }
          this.csi(s.slice(i + 2, j), s[j]);
          i = j;
        } else if (next === ']') {
          const end = s.indexOf('\x07', i);
          if (end === -1) { this.pending = s.slice(i); break; }
          i = end;
        } else {
          if (next === '7') this.saved = { row: this.row, col: this.col };
          else if (next === '8' && this.saved) ({ row: this.row, col: this.col } = this.saved);
          else if (next === 'D') { this.row++; this.line(this.row); }
          else if (next === 'M') this.row = Math.max(0, this.row - 1);
          i++;
        }
        continue;
      }
      if (ch === '\n') { this.row++; this.col = 0; this.line(this.row); continue; }
      if (ch === '\r') { this.col = 0; continue; }
      if (ch === '\b') { this.col = Math.max(0, this.col - 1); continue; }
      if (ch === '\t') { do this.put(' '); while (this.col % 8); continue; }
      if (ch < ' ') continue;
      // Surrogate pairs stay together as one cell.
      const code = s.codePointAt(i);
      const glyph = String.fromCodePoint(code);
      if (glyph.length === 2) i++;
      this.put(glyph);
    }
    this.version++;
  }

  /** Lines in use (a trailing empty line under the cursor counts only if the cursor is on it). */
  get length() { return this.lines.length; }

  /** Line n as a string of exactly `w` columns, styles included (blank past the end). */
  render(n, w = this.width) {
    const l = this.lines[n] ?? [];
    let out = '', cur = '';
    for (let x = 0; x < w; x++) {
      const cell = l[x] ?? { ch: ' ', st: '' };
      if (cell.st !== cur) { out += `${ESC}[0m` + cell.st; cur = cell.st; }
      out += cell.ch;
    }
    return out + (cur ? `${ESC}[0m` : '');
  }

  /** Plain text of the whole transcript (for tests and copying). */
  text() { return this.lines.map((l) => l.map((c) => c.ch).join('').replace(/\s+$/, '')).join('\n'); }
}
