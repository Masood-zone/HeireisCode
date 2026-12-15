// Theme, layout helpers, spinner and streaming markdown renderer for HeireisChat CLI.

const ttyColor = process.stdout.isTTY && !process.env.NO_COLOR;

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `\x1b[38;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
};

// ── Themes ──────────────────────────────────────────────────────────────────
// Each theme sets five colours. `mono` (null) turns colour off but keeps bold/italic.
export const THEMES = {
  // dark/light use the HeireisChat brand colours: halo gold, ivory and deep navy.
  dark: { accent: '#E8C468', light: '#F5F1E6', grey: '#8A93A8', green: '#7FB069', red: '#D16969' },
  light: { accent: '#8A6C22', light: '#14213D', grey: '#5B6478', green: '#3E7A2A', red: '#B03030' },
  ocean: { accent: '#4FA3D9', light: '#8CC8EE', grey: '#7D8A96', green: '#5FBF9F', red: '#E06C75' },
  forest: { accent: '#6FAF5B', light: '#A8D69A', grey: '#87907F', green: '#4FC08D', red: '#D16969' },
  purple: { accent: '#BD93F9', light: '#FF79C6', grey: '#7A80A8', green: '#50FA7B', red: '#FF5555' },
  'high-contrast': { accent: '#FFB000', light: '#FFFFFF', grey: '#C8C8C8', green: '#00FF66', red: '#FF4040' },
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
export const cols = () => Math.max(40, Math.min(process.stdout.columns || 100, 120));
export const out = (s = '') => process.stdout.write(s);
export const line = (s = '') => process.stdout.write(s + '\n');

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
export const MARK = '✧';

/** The halo H: two uprights with a halo threaded through them, and wings. */
const BANNER = [
  ['   \\\\\\  ', '█▌', '╭────╮', '▐█', '  ///'],
  ['    \\\\\\ ', '█▌', '══════', '▐█', ' ///'],
  ['        ', '█▌', '╰────╯', '▐█', ''],
  ['        ', '█▌', '      ', '▐█', ''],
];

/** Print the logo banner, only on a colour-capable terminal wide enough for it. */
export function banner() {
  if (!process.stdout.isTTY || cols() < 60) return;
  for (const [wingL, l, halo, r, wingR] of BANNER) {
    line(c.accent(wingL) + c.light(l) + c.accent(halo) + c.light(r) + c.accent(wingR));
  }
}

/** "Auto" / "Manual" / "UltraCode", coloured. */
export function modeBadge(mode) {
  return mode === 'ultracode' ? c.red(c.bold('UltraCode')) : mode === 'manual' ? c.accent('Manual') : c.green('Auto');
}

export function welcome({ model, provider, cwd, thinking, contextWindow, maxTokens, permissions }) {
  const inner = Math.min(cols() - 2, 76) - 4;
  const k = (n) => (n >= 1_000_000 ? `${+(n / 1_048_576).toFixed(2)}M` : `${Math.round(n / 1000)}k`);
  line();
  banner();
  line();
  box([
    `${c.accent(MARK)} Welcome to ${c.bold('HeireisChat CLI')}`,
    '',
    c.grey(`  provider: `) + truncate(provider?.name ?? provider?.id ?? '?', inner - 12),
    c.grey(`  model:    `) + truncate(model, inner - 12),
    c.grey(`  context:  `) + (contextWindow ? `${k(contextWindow)} tokens` : c.grey('unknown')) + c.grey(` · up to ${k(maxTokens)} per reply`),
    c.grey(`  cwd:      `) + truncate(cwd, inner - 12),
    c.grey(`  thinking: `) + (thinking ? c.green('on') : c.grey('off')) + c.grey(` · theme: ${themeName}`),
    c.grey(`  mode:     `) + modeBadge(permissions?.mode) + c.grey(' · Shift+Tab or /mode to change'),
    '',
    c.grey(`  /help for commands · Ctrl+C or Esc to interrupt`),
  ]);
  line();
  line(c.grey('  Tip: ask me to read, edit or create files, search the project, or run commands.'));
  line();
}

export function rule() {
  line(c.grey('─'.repeat(cols())));
}

// ── Spinner ─────────────────────────────────────────────────────────────────
const FRAMES = ['·', '∘', '○', '◌', '✧', '◌', '○', '∘']; // a halo shimmering in and out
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
