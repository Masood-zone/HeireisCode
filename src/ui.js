// Theme, layout helpers, spinner and streaming markdown renderer for HieriesChat CLI.

const ttyColor = process.stdout.isTTY && !process.env.NO_COLOR;

const rgb = (hex, layer = 38) => {
  const n = parseInt(hex.slice(1), 16);
  return `\x1b[${layer};2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
};

// ── Themes ──────────────────────────────────────────────────────────────────
// Roles: accent (primary), light (text), grey (muted), green (success / diff added),
// red (error), plan (plan mode and headings), bar (panel background behind your messages).
// Optional roles fall back when a theme leaves them out (see ROLE_FALLBACK): secondary,
// indigo (structure: headings), warn (bold text, warnings), panel, element, border,
// addBg/delBg (diff line backgrounds; none when a theme leaves them out), onAccent (text on a
// primary-coloured row: the highlighted item of a list).
// `mono` (null) turns colour off but keeps bold/italic.
export const THEMES = {
  // dark/light follow MiMoCode's default theme: neutral greys, orange primary, indigo structure.
  dark: {
    accent: '#FF6A00', light: '#EEEEEE', grey: '#808080', green: '#4FD6BE', red: '#FB7185', plan: '#818CF8', bar: '#1E1E1E',
    secondary: '#FF8A3C', indigo: '#818CF8', warn: '#FBBF24', panel: '#141414', element: '#1E1E1E', border: '#484848',
    addBg: '#20303B', delBg: '#37222C', onAccent: '#0A0A0A',
  },
  light: {
    accent: '#C45200', light: '#1A1A1A', grey: '#8A8A8A', green: '#1E725C', red: '#E11D48', plan: '#4338CA', bar: '#F0F0F0',
    secondary: '#C45200', indigo: '#4338CA', warn: '#B45309', panel: '#F5F5F5', element: '#EBEBEB', border: '#B8B8B8',
    addBg: '#D5E5D5', delBg: '#F7D8DB', onAccent: '#FFFFFF',
  },
  // The earlier HieriesChat brand palettes: halo gold, ivory and deep navy.
  halo: { accent: '#E8C468', light: '#F5F1E6', grey: '#8A93A8', green: '#7FB069', red: '#D16969', plan: '#5FB3B3', bar: '#2A2F3A' },
  'halo-light': { accent: '#8A6C22', light: '#14213D', grey: '#5B6478', green: '#3E7A2A', red: '#B03030', plan: '#1F6F6F', bar: '#E4E0D4' },
  ocean: { accent: '#4FA3D9', light: '#8CC8EE', grey: '#7D8A96', green: '#5FBF9F', red: '#E06C75', plan: '#56C2C2', bar: '#1E2A36' },
  forest: { accent: '#6FAF5B', light: '#A8D69A', grey: '#87907F', green: '#4FC08D', red: '#D16969', plan: '#5FB3B3', bar: '#232B22' },
  purple: { accent: '#BD93F9', light: '#FF79C6', grey: '#7A80A8', green: '#50FA7B', red: '#FF5555', plan: '#8BE9FD', bar: '#2B2640' },
  'high-contrast': { accent: '#FFB000', light: '#FFFFFF', grey: '#C8C8C8', green: '#00FF66', red: '#FF4040', plan: '#00E5FF', bar: '#303030' },
  mono: null,
};
// Optional roles a theme may leave out, and the role each one borrows instead.
const ROLE_FALLBACK = { secondary: 'accent', indigo: 'plan', warn: 'accent', panel: 'bar', element: 'bar', border: 'grey', onAccent: 'bar' };
const resolve = (t) => (t ? { ...Object.fromEntries(Object.entries(ROLE_FALLBACK).map(([k, from]) => [k, t[from]])), ...t } : null);

let palette = resolve(THEMES.dark);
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
  secondary: paint('secondary'),
  indigo: paint('indigo'),
  warn: paint('warn'),
  border: paint('border'),
  bold: style('\x1b[1m', '\x1b[22m'),
  italic: style('\x1b[3m', '\x1b[23m'),
};

// Raw open codes: a role as foreground or background ('' without colour or when the theme lacks it).
export const fg = (k) => (ttyColor && palette?.[k] ? rgb(palette[k]) : '');
export const bg = (k) => (ttyColor && palette?.[k] ? rgb(palette[k], 48) : '');
export const RESET = ttyColor ? '\x1b[0m' : '';

// Raw open codes for the streaming renderer (it switches styles mid-stream).
const ON = {};
function refreshOn() {
  const col = (k) => (ttyColor && palette ? rgb(palette[k]) : '');
  const st = (s) => (ttyColor ? s : '');
  Object.assign(ON, {
    // MiMoCode's markdown roles: bold in warning orange, inline code in primary, headings in indigo.
    bold: st('\x1b[1m') + col('warn'), code: col('accent'), head: st('\x1b[1m') + col('indigo'),
    // Code blocks sit on the panel background; `bar` is the thin rule beside thinking.
    fence: col('light') + bg('panel'), fenceLabel: col('grey') + bg('panel'), bullet: col('accent'), bar: col('border'),
    grey: col('grey') + st('\x1b[3m'), reset: st('\x1b[0m'),
  });
}
refreshOn();

/** Switch theme. Returns false for an unknown name. */
export function setTheme(name) {
  if (!name || !(name in THEMES)) return false;
  palette = resolve(THEMES[name]);
  themeName = name;
  refreshOn();
  return true;
}

export const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
/** Visible width (ANSI codes removed). */
export const width = (s) => [...stripAnsi(String(s))].length;
// Full-screen mode sends output to its transcript and has its own width (see setSink).
let sink = null;
let widthOverride = null;
/** Send everything out() writes to fn instead of the terminal, with cols() = colsFn(); setSink(null) undoes it. */
export function setSink(fn, colsFn = null) { sink = fn; widthOverride = fn ? colsFn : null; }
export const cols = () => (widthOverride ? widthOverride() : Math.max(40, Math.min(process.stdout.columns || 100, 120)));

// ── Live area ───────────────────────────────────────────────────────────────
// A few rows kept under the output while a reply streams (what you type meanwhile, queued
// messages, a /btw answer). Every write goes through out(): it lifts the rows off first when
// the text could reach them (a newline, or a line long enough to wrap), then draws them again
// under wherever the output ended. A write that stays on the current line (the spinner) leaves them.
const live = { rows: [], shown: 0, col: 0, timer: null };
const rawWrite = (s) => process.stdout.write(s);
// Control sequences, for measuring how far a write moves the cursor.
const CONTROL = /\x1b\[[0-9;?>]*[A-Za-z]|\x1b[78DEM]|\x1b\][^\x07]*\x07/g;
export const termCols = () => (widthOverride ? widthOverride() : process.stdout.columns || 80);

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
  if (sink) { sink(s); return true; }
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

/**
 * A panel, MiMoCode style (it replaced the rounded box): rows on the panel background with a
 * thick bar in `color` down the left and a padding row above and below. `rows` may contain ANSI
 * codes; they must already fit. Returns the inner width.
 */
export function box(rows, color = c.accent, width = Math.min(cols() - 2, 76)) {
  const inner = width - 4;
  const back = bg('panel');
  // Styled text resets the background at its end: put the panel colour back after every reset.
  const keep = (r) => (back ? String(r).split(RESET).join(RESET + back) : String(r));
  const row = (r = '') => line(back + color('┃') + back + ' ' + keep(r) + back + ' '.repeat(Math.max(0, inner - width_(r))) + '  ' + RESET);
  row();
  rows.forEach((r) => row(r));
  row();
  return inner;
}
const width_ = (s) => [...stripAnsi(String(s))].length;

/**
 * One row of a pick list. The selected row is a bar of the primary colour across the list, as in
 * MiMoCode's dialogs; without colour it is marked "❯ " instead.
 */
export function pickRow(text, selected, w = cols() - 2) {
  if (!selected) return '  ' + text;
  if (!(ttyColor && palette)) return '❯ ' + text;
  const plain = truncate(stripAnsi(String(text)), w - 2);
  return bg('accent') + fg('onAccent') + '\x1b[1m' + '❯ ' + plain + ' '.repeat(Math.max(0, w - 2 - [...plain].length)) + RESET;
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
  return mode === 'ultracode' ? c.red(c.bold('UltraCode')) : modeColor(mode)(modeName(mode));
}

/** The painter for a permission mode's colour. */
// Like MiMoCode's agents: the everyday mode (Auto, its "Build") in the primary orange, Plan in indigo.
export const modeColor = (mode) => (mode === 'ultracode' ? c.red : mode === 'manual' ? c.warn : mode === 'plan' ? c.plan : c.accent);
/** "Auto" / "Manual" / "Plan" / "UltraCode". */
export const modeName = (mode) => ({ ultracode: 'UltraCode', manual: 'Manual', plan: 'Plan' })[mode] ?? 'Auto';

/**
 * The header: the logo on the left; name and version, model and folder beside it, in MiMoCode's
 * quiet style (text for what matters, muted for the rest).
 * info: { version, model, modelSpec, provider, cwd, contextWindow, thinking }
 */
export function welcome({ version, modelSpec, model, provider, cwd, contextWindow, thinking }) {
  const k = (n) => (n >= 1_000_000 ? `${+(n / 1_048_576).toFixed(2)}M` : `${Math.round(n / 1000)}k`);
  const logo = logoLines();
  const room = cols() - width(logo[0]) - 6;
  const home = process.env.USERPROFILE || process.env.HOME;
  const where = home && String(cwd).toLowerCase().startsWith(home.toLowerCase()) ? '~' + String(cwd).slice(home.length) : String(cwd);
  const rest = [provider?.name ?? provider?.id, contextWindow && `${k(contextWindow)} context`, !thinking && 'thinking off'].filter(Boolean);
  const name = model || modelSpec || '?';
  // The three text lines sit beside the middle of the logo.
  const right = [
    '',
    c.bold(c.light('HieriesChat')) + (version ? c.grey(` v${version}`) : ''),
    c.light(truncate(name, room)) + c.grey(truncate(rest.length ? ' · ' + rest.join(' · ') : '', Math.max(0, room - name.length))),
    c.grey(truncate(where, room)),
  ];
  line();
  logo.forEach((row, i) => line(' ' + row + '    ' + (right[i] ?? '')));
  line();
}

/** One tip under the header, MiMoCode style: "● Tip  Esc twice on an empty prompt undoes file changes". */
export function tipLine(text) {
  line('  ' + c.accent('●') + ' ' + c.light('Tip') + '  ' + c.grey(text));
}

export function rule() {
  line(c.grey('─'.repeat(cols())));
}

/**
 * Your message as it appears in the transcript, MiMoCode style: a panel with a thick bar in the
 * mode's colour down its left edge and a padding row above and below the text.
 */
export function userEcho(text, mode = 'auto') {
  const w = cols();
  const barFg = fg({ ultracode: 'red', manual: 'warn', plan: 'plan' }[mode] ?? 'accent');
  const n = Math.max(1, w - 4); // "┃ " + text + one space of right padding
  // Long lines wrap onto more rows of the panel, so the whole message stays visible.
  const rows = String(text).split('\n').flatMap((r) => {
    const a = [...r];
    if (a.length <= n) return [r];
    const out = [];
    for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n).join(''));
    return out;
  });
  const row = (body = '') => line(bg('bar') + barFg + '┃ ' + fg('light') + body + ' '.repeat(Math.max(0, w - 2 - [...body].length)) + RESET);
  row();
  rows.forEach((r) => row(truncate(r, n)));
  row();
}

/** A line pushed to the right edge, for notices above the input ("✔ Update installed · Restart to update"). */
export function rightAligned(text) {
  return ' '.repeat(Math.max(0, cols() - 2 - width(text))) + text;
}

/** The bar down the left of the input, in the mode's colour: "┃ " (or "┃" alone for a padding row). */
export const promptBar = (mode, padding = false) => modeColor(mode)(padding ? '┃' : '┃ ');

/**
 * The rows under the input, MiMoCode style: the bar continues to a meta row (mode · model ·
 * provider, with context use on the right), then a muted row of key hints.
 * note: a one-off message shown instead of the hints (why a paste wasn't attached, …).
 */
export function promptFooter({ mode, model, provider, context = '', note = '' }) {
  const w = cols() - 2;
  const left = promptBar(mode) + modeColor(mode)(modeName(mode)) + '  ' + c.light(model ?? '') + (provider ? '  ' + c.grey(provider) : '');
  const gap = w - width(left) - width(context);
  const meta = gap > 1 ? left + ' '.repeat(gap) + c.grey(context) : truncate(stripAnsi(left), w);
  const hints = mode === 'ultracode'
    ? c.red('UltraCode: nothing asks') + c.grey(' · /mode to change')
    : c.grey('shift+tab ') + c.light('mode') + c.grey('  / ') + c.light('commands') + c.grey('  @ ') + c.light('files') + c.grey('  esc ') + c.light('interrupt');
  const last = note ? '  ' + c.grey(truncate(note, w - 2)) : ' '.repeat(Math.max(0, w - width(hints))) + hints;
  return [meta, last];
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
  if (h) return c.bold(h[1].length <= 2 ? c.indigo(h[2]) : c.light(h[2]));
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
// MiMoCode's working indicator: a short block sliding back and forth along a track, with a fading tail.
const TRACK = 8;
const VERBS = ['Thinking', 'Pondering', 'Brewing', 'Cogitating', 'Musing', 'Percolating', 'Mulling', 'Noodling', 'Conjuring', 'Simmering'];

/** Frame i of the sliding block: "■■■⬝⬝⬝⬝⬝" with the head in primary and the tail dimmer. */
export function spinnerFrame(i) {
  const span = TRACK - 1;
  const step = i % (span * 2);
  const head = step <= span ? step : span * 2 - step;
  const dir = step < span ? -1 : 1; // the tail trails behind the way the block is moving
  let s = '';
  for (let x = 0; x < TRACK; x++) {
    const d = (x - head) * dir;
    s += d === 0 ? c.accent('■') : d === 1 ? c.secondary('■') : d === 2 ? c.grey('■') : c.border('⬝');
  }
  return s;
}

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
      out('\r\x1b[2K  ' + spinnerFrame(i++) + '  ' + c.light(this.verb + '…') + c.grey(`  ${secs}s${detail} · esc interrupt`));
    };
    draw();
    this.timer = setInterval(draw, 80);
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
 * Renders assistant text as it streams, MiMoCode style: plain text indented two columns (no
 * marker), **bold**, `code`, # headings, list bullets in the primary colour, and ``` fences as a
 * panel. Characters whose meaning depends on what comes next are held back until known.
 */
export class MarkdownStream {
  constructor() {
    this.buf = '';
    this.started = false;
    this.lineStart = true;
    this.bold = false;
    this.code = false;
    this.fence = false;
    this.panel = false; // the current screen line is a panel row (padded to the panel width at its end)
    this.pcol = 0;      // characters written on the current panel row
  }

  style() {
    let s = ON.reset;
    if (this.fence) return s + ON.fence;
    if (this.bold) s += ON.bold;
    if (this.code) s += ON.code;
    return s;
  }

  /** Start a panel row (the text indent is already written). */
  openPanel(label = '') {
    this.panel = true;
    this.pcol = 1 + [...label].length;
    return ON.reset + ON.fence + ' ' + (label ? ON.fenceLabel + label + ON.fence : '');
  }

  /** Fill the rest of a panel row with the panel colour. */
  closePanel() {
    if (!this.panel) return '';
    this.panel = false;
    return ' '.repeat(Math.max(0, cols() - 2 - this.pcol)) + ON.reset;
  }

  write(text) {
    this.buf += text;
    this.flush(false);
  }

  end() {
    this.flush(true);
    if (this.started) out(this.closePanel() + ON.reset + '\n');
  }

  flush(final) {
    let o = '';
    let i = 0;
    const b = this.buf;
    while (i < b.length) {
      if (!this.started) {
        // Skip leading blank lines before the first visible text.
        if (b[i] === '\n') { i++; continue; }
        o += '  ';
        this.started = true;
      }

      if (this.lineStart) {
        const nl = b.indexOf('\n', i);
        const rest = b.slice(i, nl === -1 ? undefined : nl);
        // Whole-line constructs need the full line (or at least their prefix) before we can style them.
        const partial = rest.startsWith('```') || /^#{1,6}( |$)/.test(rest) || rest === '`' || rest === '``' || /^#+$/.test(rest)
          || (!this.fence && /^\s*([-*]|\d+\.?)$/.test(rest));
        if (partial && nl === -1 && !final) break;
        if (rest.trimStart().startsWith('```')) {
          // Opening fence: a panel row with the language; closing fence: an empty panel row.
          const opening = !this.fence;
          this.fence = opening;
          o += this.openPanel(opening ? rest.trim().slice(3).trim() : '');
          if (!opening) o += this.closePanel() + this.style();
          i = nl === -1 ? b.length : nl;
          this.lineStart = false;
          continue;
        }
        if (this.fence) {
          o += this.openPanel();
        } else {
          if (/^#{1,6} /.test(rest)) {
            o += ON.reset + ON.head + rest.replace(/^#+ /, '') + ON.reset + this.style();
            i = nl === -1 ? b.length : nl;
            this.lineStart = false;
            continue;
          }
          const li = /^(\s*)([-*]|\d+\.) /.exec(rest);
          if (li) {
            o += li[1] + ON.reset + ON.bullet + (/\d/.test(li[2]) ? li[2] : '•') + ' ' + this.style();
            i += li[0].length;
          }
        }
        this.lineStart = false;
      }

      const ch = b[i];
      if (ch === '\n') {
        this.code = false;
        o += this.closePanel() + ON.reset + '\n  ' + this.style();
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
      if (this.panel) this.pcol++;
      i++;
    }
    this.buf = b.slice(i);
    if (o) out(o);
  }
}

/** The model's reasoning: muted italic text beside a thin rule, headed "Thinking:". */
export class ThinkingStream {
  constructor() { this.started = false; this.lastNl = true; }
  write(text) {
    const lead = ON.reset + '  ' + ON.bar + '│ ' + ON.grey;
    if (!this.started) {
      text = text.replace(/^\s+/, '');
      if (!text) return;
      out(lead + 'Thinking: ');
      this.started = true;
    }
    out(ON.grey + text.replace(/\n/g, '\n' + lead) + ON.reset);
    this.lastNl = text.endsWith('\n');
  }
  end() {
    if (this.started) out(ON.reset + '\n\n');
  }
}

// One glyph per kind of tool, as MiMoCode draws them: reads point in, writes point out.
const TOOL_GLYPH = {
  Read: '→', List: '→', Search: '✱', Write: '←', Append: '←', Update: '←', Move: '←',
  Bash: '$', Fetch: '%', WebSearch: '%', Todos: '☰', Skill: '✧', Plan: '◆', Task: '◉',
};

/** A tool call as one line: "→ Read src/app.js", "$ npm test". */
export function toolHeader(name, arg) {
  const glyph = TOOL_GLYPH[name] ?? '⚙';
  const head = name === 'Bash' ? '' : c.light(name) + (arg ? ' ' : '');
  line('  ' + c.grey(glyph) + ' ' + head + (arg ? (name === 'Bash' ? c.light(arg) : c.grey(arg)) : ''));
}

/** What the tool did, muted and indented under its name (errors in red). */
export function toolResult(text, isError = false) {
  for (const l of String(text).split('\n')) line('    ' + (isError ? c.red(l) : c.grey(l)));
}

/** Diff rows for the edit preview: line number, then the change on a tinted row; width-limited. */
export function diffLines(startLine, oldText, newText, width) {
  const rows = [];
  const w = width - 8;
  const row = (n, sign, text, paint, tint) => {
    const body = sign + ' ' + truncate(text, w);
    return c.grey(String(n).padStart(4)) + ' ' + bg(tint) + paint(body) + bg(tint) + ' '.repeat(Math.max(0, width - 5 - [...body].length)) + RESET;
  };
  oldText.split('\n').forEach((l, k) => rows.push(row(startLine + k, '-', l, c.red, 'delBg')));
  newText.split('\n').forEach((l, k) => rows.push(row(startLine + k, '+', l, c.green, 'addBg')));
  if (rows.length > 30) return [...rows.slice(0, 28), c.grey(`     … ${rows.length - 28} more lines`)];
  return rows;
}
