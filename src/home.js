// The home screen, MiMoCode style: the HEIREISCHAT wordmark in the middle of the screen with the
// company name over its top-right corner, the input panel under it, key hints, one tip, the
// folder bottom-left and the version bottom-right, on a field of faint stars.
// homeScreen() only lays the screen out (a pure function of its inputs): the caller draws the
// rows and puts the input where `input` says.
import { c, bg, RESET, truncate, width as visible, modeColor, modeName } from './ui.js';
import { wordmarkLines, wordmarkGrid } from './wordmark.js';

const PLACEHOLDER = 'Type your message... (type / for commands)';

/** Faint stars at fixed places (the same on every draw), skipping cells that hold content. */
function starAt(r, col, seed) {
  let h = (r * 73856093) ^ (col * 19349663) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  const v = (h >>> 0) % 1000;
  return v < 4 ? '✧' : v < 7 ? '✦' : null;
}

/** "key label" pairs as hint text: the key bright, the label muted. */
const hint = (pairs) => pairs.map(([k, label]) => c.light(k) + ' ' + c.grey(label)).join('   ');

/**
 * Lay out the home screen for a terminal `cols` × `rows`.
 * info: { mode, model, provider, version, cwd, tip, company, text }
 * Returns { lines (one per screen row), input: { row, col, width } } where input is the place
 * of the text on the input row (after the bar), for the caller's line editor.
 */
export function homeScreen({ cols, rows, mode = 'auto', model = '', provider = '', version = '', cwd = '', tip = '', company = 'HeireisTechCompany', text = '' }) {
  const big = cols >= wordmarkGrid('HEIREIS', 'CHAT', 2).width + 6;
  const scale = big ? 2 : 1;
  const markW = wordmarkGrid('HEIREIS', 'CHAT', scale).width;
  const W = Math.min(cols - 4, Math.max(markW, 72)); // the width of the centred block
  const left = Math.max(0, Math.floor((cols - W) / 2));

  // Content rows of the block, top to bottom, each { text, bgRow } (bgRow: painted across W).
  const block = [];
  block.push({ text: ' '.repeat(Math.max(0, markW - company.length)) + c.grey(company) });
  const paint = (part, s) => (part === 'a' ? c.accent(s) : c.grey(s));
  const mark = wordmarkLines(paint, { scale });
  const markPad = ' '.repeat(Math.floor((W - markW) / 2));
  block[0].text = markPad + block[0].text;
  for (const l of mark) block.push({ text: markPad + l });
  block.push({ text: '' });

  // The input panel: a bar in the mode's colour down its left edge, on the panel background.
  const bar = modeColor(mode)('┃');
  const inner = W - 4;
  const shown = text ? c.light(truncate(text, inner)) : c.grey(truncate(PLACEHOLDER, inner));
  const meta = modeColor(mode)(modeName(mode)) + c.grey(' · ') + c.bold(c.light(truncate(model, Math.max(10, inner - 30)))) + (provider ? ' ' + c.grey(provider) : '');
  const inputIndex = block.length + 1;
  for (const r of ['', shown, '', meta, '']) block.push({ text: bar + '   ' + r, panel: true });

  // Key hints under the panel: what changes the session on the left, what goes in the message on the right.
  const l = hint([['shift+tab', 'switch mode'], ['/model', 'model']]);
  const rgt = hint([['@', 'attach file'], ['alt+v', 'image'], ['/', 'commands']]);
  block.push({ text: ' ' + l + ' '.repeat(Math.max(2, W - 2 - visible(l) - visible(rgt))) + rgt });
  block.push({ text: '' }, { text: '' });
  if (tip) {
    // Commands in the tip ("/connect") stand out, as in MiMoCode.
    const t = c.accent('●') + ' ' + c.accent('Tip') + ' ' + tip.split(/(\/[\w-]+)/).map((p, i) => (i % 2 ? c.light(p) : c.grey(p))).join('');
    block.push({ text: ' '.repeat(Math.max(0, Math.floor((W - visible(t)) / 2))) + t });
  }

  // Centre the block, a little above the middle like MiMoCode.
  const top = Math.max(0, Math.floor((rows - block.length) / 2) - 1);
  const lines = [];
  const back = bg('element');
  for (let r = 0; r < rows; r++) {
    const b = block[r - top];
    let pieces = []; // [col, text, visibleWidth, panel]
    if (b) {
      const t = b.text;
      pieces.push([left, t, b.panel ? W : visible(t), b.panel]);
    }
    if (r === rows - 1) {
      const where = c.grey(truncate(cwd, Math.floor(cols / 2)));
      const ver = c.grey(version);
      pieces = [[2, where, visible(where)], [cols - 2 - visible(ver), ver, visible(ver)]];
    }
    let s = '', col = 0;
    const gap = (to) => {
      for (; col < to; col++) {
        const star = r > 0 && r < rows - 1 ? starAt(r, col, 7) : null;
        s += star ? (star === '✦' ? c.grey(star) : c.border(star)) : ' ';
      }
    };
    for (const [at, t, w, panel] of pieces) {
      gap(at);
      if (panel) {
        // The background must survive the resets inside styled text.
        s += back + (back ? t.split(RESET).join(RESET + back) : t) + back + ' '.repeat(Math.max(0, w - visible(t))) + RESET;
      } else s += t;
      col = at + w;
    }
    gap(cols);
    lines.push(s);
  }
  return { lines, input: { row: top + inputIndex, col: left + 4, width: inner } };
}
