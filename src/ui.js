// Theme, layout helpers, spinner and streaming markdown renderer for HeireisChat CLI.

const ttyColor = process.stdout.isTTY && !process.env.NO_COLOR;

const rgb = (hex, layer = 38) => {
  const n = parseInt(hex.slice(1), 16);
  return `\x1b[${layer};2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
};

// ── Themes ──────────────────────────────────────────────────────────────────
// Each theme sets seven colours: five for text, `plan` for plan mode and `bar`, the background
// of your echoed messages. `mono` (null) turns colour off but keeps bold/italic.
export const THEMES = {
  // dark/light use the HeireisChat brand colours: halo gold, ivory and deep navy.
  dark: { accent: '#E8C468', light: '#F5F1E6', grey: '#8A93A8', green: '#7FB069', red: '#D16969', plan: '#5FB3B3', bar: '#2A2F3A' },
  light: { accent: '#8A6C22', light: '#14213D', grey: '#5B6478', green: '#3E7A2A', red: '#B03030', plan: '#1F6F6F', bar: '#E4E0D4' },
  ocean: { accent: '#4FA3D9', light: '#8CC8EE', grey: '#7D8A96', green: '#5FBF9F', red: '#E06C75', plan: '#56C2C2', bar: '#1E2A36' },
  forest: { accent: '#6FAF5B', light: '#A8D69A', grey: '#87907F', green: '#4FC08D', red: '#D16969', plan: '#5FB3B3', bar: '#232B22' },
  purple: { accent: '#BD93F9', light: '#FF79C6', grey: '#7A80A8', green: '#50FA7B', red: '#FF5555', plan: '#8BE9FD', bar: '#2B2640' },
  'high-contrast': { accent: '#FFB000', light: '#FFFFFF', grey: '#C8C8C8', green: '#00FF66', red: '#FF4040', plan: '#00E5FF', bar: '#303030' },
  mono: null,
};
let palette = THEMES.dark;
let themeName = 'dark';
export const currentTheme = () => themeName;

const paint = (key) => (s) => (ttyColor && palette ? `${rgb(palette[key])}${s}\x1b[0m` : String(s));
const style = (open, close) => (s) => (ttyColor ? `${open}${s}${close}` : String(s));

export const c = {
  accent: paint('accent'),
  light: paint('light'),
  grey: paint('grey'),
  green: paint('green'),
  red: paint('red'),
  plan: paint('plan'),
  bold: style('\x1b[1m', '\x1b[22m'),
  italic: style('\x1b[3m', '\x1b[23m'),
};

// Raw open codes for the streaming renderer (it switches styles mid-stream).
const ON = {};
function refreshOn() {
  const col = (k) => (ttyColor && palette ? rgb(palette[k]) : '');
  const st = (s) => (ttyColor ? s : '');
  Object.assign(ON, {
    bold: st('\x1b[1m'), code: col('light'), fence: col('light'), head: st('\x1b[1m') + col('accent'),
    grey: col('grey') + st('\x1b[3m'), reset: st('\x1b[0m'),
  });
}
refreshOn();

/** Switch theme. Returns false for an unknown name. */
export function setTheme(name) {
  if (!name || !(name in THEMES)) return false;
  palette = THEMES[name];
  themeName = name;
  refreshOn();
  return true;
}

export const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
/** Visible width (ANSI codes removed). */
export const width = (s) => [...stripAnsi(String(s))].length;
export const cols = () => Math.max(40, Math.min(process.stdout.columns || 100, 120));

// ── Live area ───────────────────────────────────────────────────────────────
// A few rows kept under the output while a reply streams (what you type meanwhile, queued
// messages, a /btw answer). Every write goes through out(): it lifts the rows off first when
// the text could reach them (a newline, or a line long enough to wrap), then draws them again
// under wherever the output ended. A write that stays on the current line (the spinner) leaves them.
const live = { rows: [], shown: 0, col: 0, timer: null };
const rawWrite = (s) => process.stdout.write(s);
// Control sequences, for measuring how far a write moves the cursor.
const CONTROL = /\x1b\[[0-9;?>]*[A-Za-z]|\x1b[78DEM]|\x1b\][^\x07]*\x07/g;
export const termCols = () => process.stdout.columns || 80;

const eraseLive = () => {
  if (!live.shown) return;
  rawWrite('\x1b7\x1b[1E\x1b[J\x1b8'); // save cursor, next line, clear to the end of the screen, restore
  live.shown = 0;
};

const drawLive = () => {
  live.timer = null;
  eraseLive();
  const rows = live.rows;
  if (!rows.length || !process.stdout.isTTY) return;
  const n = rows.length;
  // ESC D moves down one row (scrolling at the bottom) and keeps the column; then come back up.
  // That leaves n free rows under the cursor without moving the output's own position.
  rawWrite('\x1bD'.repeat(n) + `\x1b[${n}A` + '\x1b7\x1b[1E\x1b[J' + rows.join('\r\n') + '\x1b8');
  live.shown = n;
};

/** Show these rows under the output (each must already fit on one screen row); [] removes them. */
export function setLive(rows) {
  live.rows = rows;
  if (live.timer) { clearTimeout(live.timer); live.timer = null; }
  if (live.rows.length) drawLive(); else eraseLive();
}

/** Track the cursor's column after writing s (good enough to know when a write could wrap). */
function advance(s) {
  const plain = String(s).replace(CONTROL, '');
  const cut = Math.max(plain.lastIndexOf('\n'), plain.lastIndexOf('\r'));
  live.col = cut >= 0 ? [...plain.slice(cut + 1)].length : live.col + [...plain].length;
}

export const out = (s = '') => {
  s = String(s);
  if (!live.shown && !live.rows.length) { advance(s); return rawWrite(s); }
  const plain = s.replace(CONTROL, '');
  const fromCol = /[\r]/.test(plain) ? 0 : live.col;
  const tail = plain.slice(Math.max(plain.lastIndexOf('\r'), -1) + 1);
  const staysOnLine = !plain.includes('\n') && fromCol + [...tail].length < termCols();
  if (!staysOnLine) eraseLive();
  advance(s);
  const r = rawWrite(s);
  // Redraw a moment later, so a burst of streamed text redraws once.
  if (!staysOnLine && live.rows.length && !live.timer) live.timer = setTimeout(drawLive, 30);
  return r;
};
export const line = (s = '') => out(s + '\n');

export function truncate(s, n) {
  s = String(s);
  return s.length > n ? s.slice(0, Math.max(0, n - 1)) + '…' : s;
}

/** Draw a rounded box. `rows` may contain ANSI codes; they must already fit the width. */
export function box(rows, color = c.accent, width = Math.min(cols() - 2, 76)) {
  const inner = width - 4;
  line(color('╭' + '─'.repeat(width - 2) + '╮'));
  for (const r of rows) {
    const pad = Math.max(0, inner - stripAnsi(r).length);
    line(color('│') + ' ' + r + ' '.repeat(pad) + ' ' + color('│'));
  }
  line(color('╰' + '─'.repeat(width - 2) + '╯'));
  return inner;
}

/** The brand glyph used inline (welcome, goodbye, thinking). */
export const MARK = '✦';

/**
 * The logo (assets/icon.svg) as pixel art: a sparkle inside an open halo, over an H.
 * One character is two square pixels stacked (upper/lower half block), so each row pair below
 * becomes one terminal line. a = accent (gold), l = light (the H), . = empty.
 */
const LOGO_PIXELS = [
  '.....a.....',
  '.aa.aaa.aa.',
  'a....a....a',
  '.aa.....aa.',
  '...........',
  '.lll...lll.',
  '.lll...lll.',
  '.lllllllll.',
  '.lll...lll.',
  '.lll...lll.',
];

/** LOGO_PIXELS as terminal lines, coloured from the current theme (plain blocks without colour). */
export function logoLines() {
  const hex = (k) => (k === '.' ? null : palette?.[k === 'a' ? 'accent' : 'light']);
  const out = [];
  for (let y = 0; y < LOGO_PIXELS.length; y += 2) {
    let row = '', open = '';
    for (let x = 0; x < LOGO_PIXELS[y].length; x++) {
      const top = LOGO_PIXELS[y][x], bottom = LOGO_PIXELS[y + 1]?.[x] ?? '.';
      const glyph = top === '.' ? (bottom === '.' ? ' ' : '▄') : bottom === '.' ? '▀' : '█';
      let code = '';
      if (ttyColor && palette && glyph !== ' ') {
        // Two colours in one cell: the upper half in the text colour, the lower in the background.
        code = top !== '.' && bottom !== '.' && top !== bottom ? rgb(hex(top)) + rgb(hex(bottom), 48) : rgb(hex(top === '.' ? bottom : top));
      }
      if (code !== open && glyph !== ' ') { row += (open ? '\x1b[0m' : '') + code; open = code; }
      else if (glyph === ' ' && open && open.includes('[48;')) { row += '\x1b[0m'; open = ''; }
      row += glyph === '█' && code.includes('[48;') ? '▀' : glyph;
    }
    out.push(row + (open ? '\x1b[0m' : ''));
  }
  return out;
}

/** "Auto" / "Manual" / "Plan" / "UltraCode", coloured. */
export function modeBadge(mode) {
  return mode === 'ultracode' ? c.red(c.bold('UltraCode')) : mode === 'manual' ? c.accent('Manual') : mode === 'plan' ? c.plan('Plan') : c.green('Auto');
}

/**
 * The header: the mascot on the left, name and version, model and folder on the right.
 * info: { version, model, provider, cwd, contextWindow, thinking }
 */
export function welcome({ version, modelSpec, model, provider, cwd, contextWindow, thinking }) {
  const k = (n) => (n >= 1_000_000 ? `${+(n / 1_048_576).toFixed(2)}M` : `${Math.round(n / 1000)}k`);
  const logo = logoLines();
  const room = cols() - width(logo[0]) - 6;
  // The three text lines sit beside the middle of the logo.
  const right = [
    '',
    c.bold('HeireisChat CLI') + (version ? c.grey(` v${version}`) : ''),
    c.grey(truncate(`${modelSpec || model} · ${provider?.name ?? provider?.id ?? '?'}${contextWindow ? ` · ${k(contextWindow)} context` : ''}${thinking ? '' : ' · thinking off'}`, room)),
    c.grey(truncate(cwd, room)),
  ];
  line();
  logo.forEach((row, i) => line(' ' + row + '    ' + (right[i] ?? '')));
  line();
}

/** A grey side-bar note under the header, e.g. "│ /help for commands · …". */
export function headerNote(text) {
  line(c.grey('│ ') + c.grey(text));
}

export function rule() {
  line(c.grey('─'.repeat(cols())));
}

/** Your message as it appears in the transcript: on a shaded bar across the screen. */
export function userEcho(text) {
  const w = cols();
  // Long lines wrap onto more rows of the bar, so the whole message stays visible.
  const rows = String(text).split('\n').flatMap((r) => {
    const a = [...r];
    const n = Math.max(1, w - 3);
    if (a.length <= n) return [r];
    const out = [];
    for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n).join(''));
    return out;
  });
  const bar = ttyColor && palette ? rgb(palette.bar, 48) : '';
  const fg = ttyColor && palette ? rgb(palette.light) : '';
  const dim = ttyColor && palette ? rgb(palette.grey) : '';
  const reset = ttyColor ? '\x1b[0m' : '';
  rows.forEach((r, i) => {
    const head = i === 0 ? '❯ ' : '  ';
    const body = truncate(r, w - 3);
    const pad = ' '.repeat(Math.max(0, w - 2 - [...body].length));
    line(bar + dim + head + fg + body + pad + reset);
  });
}

/** A line pushed to the right edge, for notices above the input ("✔ Update installed · Restart to update"). */
export function rightAligned(text) {
  return ' '.repeat(Math.max(0, cols() - 2 - width(text))) + text;
}

/** The status line under the input: mode on the left, extra info (context) on the right. */
export function statusLine(mode, rightText = '') {
  const cyc = c.grey(' (shift+tab to cycle)');
  const left = mode === 'plan' ? c.plan('⏸ plan mode on') + cyc
    : mode === 'manual' ? c.accent('◉ manual approval on') + cyc
    : mode === 'ultracode' ? c.red(c.bold('⏵⏵⏵ UltraCode on')) + c.grey(' · nothing asks · /mode to change')
    : c.green('⏵⏵ auto mode on') + cyc;
  const gap = cols() - 2 - width(left) - width(rightText);
  return '  ' + left + (rightText && gap > 1 ? ' '.repeat(gap) + c.grey(rightText) : '');
}

// ── Plan rendering (inside the approval box) ────────────────────────────────
function wrapText(text, w) {
  const out = [];
  for (const raw of text.split('\n')) {
    const indent = /^\s*/.exec(raw)[0];
    const words = raw.trim().split(/\s+/);
    if (!raw.trim()) { out.push(''); continue; }
    let cur = indent;
    for (const word of words) {
      if (cur.trim() && [...(cur + ' ' + word)].length > w) { out.push(cur); cur = indent + '  ' + word; }
      else cur = cur.trim() ? cur + ' ' + word : cur + word;
    }
    out.push(cur);
  }
  return out.map((l) => truncate(l, w));
}

/** Style one line of Markdown: headings, bullets, **bold** and `code`. */
function styleMd(l) {
  const h = /^(#{1,6})\s+(.*)$/.exec(l);
  if (h) return c.bold(h[1].length <= 2 ? c.accent(h[2]) : c.light(h[2]));
  let s = l.replace(/^(\s*)[-*]\s+/, '$1• ').replace(/^(\s*)(\d+)\.\s+/, '$1$2. ');
  let bold = false, code = false, o = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '*' && s[i + 1] === '*') { bold = !bold; i++; o += bold ? (ttyColor ? '\x1b[1m' : '') : (ttyColor ? '\x1b[22m' : ''); continue; }
    if (s[i] === '`') { code = !code; o += code ? (ttyColor && palette ? rgb(palette.accent) : '') : (ttyColor ? '\x1b[39m' : ''); continue; }
    o += s[i];
  }
  return o + (ttyColor ? '\x1b[0m' : '');
}

/** A Markdown plan as box rows that fit `w` columns. */
export function planRows(text, w) {
  return wrapText(String(text).replace(/\r/g, '').trim(), w).map(styleMd);
}

// ── Spinner ─────────────────────────────────────────────────────────────────
const FRAMES = ['·', '∘', '○', '◌', '✦', '◌', '○', '∘']; // a halo shimmering in and out
const VERBS = ['Thinking', 'Pondering', 'Brewing', 'Cogitating', 'Musing', 'Percolating', 'Mulling', 'Noodling', 'Conjuring', 'Simmering'];

export class Spinner {
  constructor() { this.timer = null; }
  /** Change the text while running, e.g. "Writing index.html · 8.2k chars". */
  setLabel(label, detail = '') { this.verb = label; this.detail = detail; }
  start(label) {
    if (this.timer || !process.stdout.isTTY) return;
    this.verb = label || VERBS[Math.floor(Math.random() * VERBS.length)];
    this.detail = '';
    const t0 = Date.now();
    let i = 0;
    const draw = () => {
      const secs = Math.floor((Date.now() - t0) / 1000);
      const detail = this.detail ? ` · ${this.detail}` : '';
      out('\r\x1b[2K' + c.accent(FRAMES[i++ % FRAMES.length]) + ' ' + c.light(this.verb + '…') + c.grey(` (${secs}s${detail} · esc to interrupt)`));
    };
    draw();
    this.timer = setInterval(draw, 120);
  }
  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    out('\r\x1b[2K');
  }
  get active() { return !!this.timer; }
}

// ── Streaming markdown renderer ─────────────────────────────────────────────
/**
 * Renders assistant text as it streams. Handles **bold**, `code`, # headings and
 * ``` fences. Lines after the first are indented to sit under the ⏺ marker.
 * Characters whose meaning depends on what comes next are held back until known.
 */
export class MarkdownStream {
  constructor() {
    this.buf = '';
    this.started = false;
    this.lineStart = true;
    this.bold = false;
    this.code = false;
    this.fence = false;
  }

  style() {
    let s = ON.reset;
    if (this.fence) return s + ON.fence;
    if (this.bold) s += ON.bold;
    if (this.code) s += ON.code;
    return s;
  }

  write(text) {
    this.buf += text;
    this.flush(false);
  }

  end() {
    this.flush(true);
    if (this.started) out(ON.reset + '\n');
  }

  flush(final) {
    let o = '';
    let i = 0;
    const b = this.buf;
    while (i < b.length) {
      if (!this.started) {
        // Skip leading blank lines before the first visible text.
        if (b[i] === '\n') { i++; continue; }
        o += c.accent('⏺') + ' ';
        this.started = true;
      }

      if (this.lineStart) {
        const nl = b.indexOf('\n', i);
        const rest = b.slice(i, nl === -1 ? undefined : nl);
        // Whole-line constructs need the full line before we can style them.
        if ((rest.startsWith('```') || /^#{1,6}( |$)/.test(rest) || rest === '`' || rest === '``' || /^#+$/.test(rest)) && nl === -1 && !final) break;
        if (rest.trimStart().startsWith('```')) {
          this.fence = !this.fence;
          o += ON.reset + ON.grey + (this.fence ? '┌ ' + rest.trim().slice(3) : '└') + ON.reset + this.style();
          i = nl === -1 ? b.length : nl;
          this.lineStart = false;
          continue;
        }
        if (!this.fence && /^#{1,6} /.test(rest)) {
          o += ON.reset + ON.head + rest.replace(/^#+ /, '') + ON.reset + this.style();
          i = nl === -1 ? b.length : nl;
          this.lineStart = false;
          continue;
        }
        if (this.fence) o += ON.grey + '│ ' + ON.reset + this.style();
        this.lineStart = false;
      }

      const ch = b[i];
      if (ch === '\n') {
        this.code = false;
        o += ON.reset + '\n  ' + this.style();
        this.lineStart = true;
        i++;
        continue;
      }
      if (!this.fence && ch === '*') {
        if (i + 1 >= b.length && !final) break; // need next char
        if (b[i + 1] === '*') { this.bold = !this.bold; o += this.style(); i += 2; continue; }
      }
      if (!this.fence && ch === '`') { this.code = !this.code; o += this.style(); i++; continue; }
      o += ch;
      i++;
    }
    this.buf = b.slice(i);
    if (o) out(o);
  }
}

/** Grey italic stream for the model's reasoning. */
export class ThinkingStream {
  constructor() { this.started = false; this.lastNl = true; }
  write(text) {
    if (!this.started) {
      text = text.replace(/^\s+/, '');
      if (!text) return;
      line(c.accent(MARK) + ' ' + c.grey(c.italic('Thinking…')));
      out('  ');
      this.started = true;
    }
    out(ON.grey + text.replace(/\n/g, '\n  ') + ON.reset);
    this.lastNl = text.endsWith('\n');
  }
  end() {
    if (this.started) out(ON.reset + '\n\n');
  }
}

export function toolHeader(name, arg) {
  line(c.green('⏺') + ' ' + c.bold(name) + (arg ? c.grey('(') + arg + c.grey(')') : ''));
}

export function toolResult(text, isError = false) {
  const lines = String(text).split('\n');
  lines.forEach((l, idx) => {
    const prefix = idx === 0 ? '  ⎿  ' : '     ';
    line(c.grey(prefix) + (isError ? c.red(l) : c.grey(l)));
  });
}

/** Unified-ish diff lines for the edit preview, already coloured and width-limited. */
export function diffLines(startLine, oldText, newText, width) {
  const rows = [];
  const w = width - 8;
  oldText.split('\n').forEach((l, k) => rows.push(c.grey(String(startLine + k).padStart(4)) + ' ' + c.red('- ' + truncate(l, w))));
  newText.split('\n').forEach((l, k) => rows.push(c.grey(String(startLine + k).padStart(4)) + ' ' + c.green('+ ' + truncate(l, w))));
  if (rows.length > 30) return [...rows.slice(0, 28), c.grey(`     … ${rows.length - 28} more lines`)];
  return rows;
}
