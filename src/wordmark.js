// The big pixel "HIERIESCHAT" wordmark for the home screen, drawn the way MiMoCode draws its
// name: solid block letters with a thin-line outline of the same shape set one cell down and
// right, "HIERIES" in the primary colour and "CHAT" in grey.

// 5-row bitmaps ('#' = pixel). Letters are 3 or 4 pixels wide.
const FONT = {
  H: ['#..#', '#..#', '####', '#..#', '#..#'],
  E: ['####', '#...', '###.', '#...', '####'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  R: ['###.', '#..#', '###.', '#.#.', '#..#'],
  S: ['.###', '#...', '.##.', '...#', '###.'],
  C: ['.###', '#...', '#...', '#...', '.###'],
  A: ['.##.', '#..#', '####', '#..#', '#..#'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
};

// Box-drawing pieces for the outline, keyed by which neighbours it joins: up, right, down, left.
const LINES = {
  '0000': ' ', '1000': '│', '0010': '│', '1010': '│', '0100': '─', '0001': '─', '0101': '─',
  '0110': '┌', '0011': '┐', '1100': '└', '1001': '┘',
  '1110': '├', '1011': '┤', '0111': '┬', '1101': '┴', '1111': '┼',
};

/**
 * The wordmark as a grid of cells for a given horizontal scale (2: each pixel two columns wide,
 * which makes the pixels look square; 1: half as wide, for narrow terminals).
 * Returns { width, height, cells } where cells[y][x] = { ch, part } and part is 'a' (the first
 * word, primary colour), 'b' (the second, grey) or null (empty).
 */
export function wordmarkGrid(first = 'HIERIES', second = 'CHAT', scale = 2) {
  const letters = [...first].map((ch) => ({ ch, part: 'a' })).concat([...second].map((ch) => ({ ch, part: 'b' })));
  const gap = 1;
  const rows = 5;
  // Solid pixels, as cells.
  const solid = Array.from({ length: rows }, () => []);
  let x = 0;
  for (const [i, { ch, part }] of letters.entries()) {
    const g = FONT[ch];
    const w = g[0].length * scale;
    for (let y = 0; y < rows; y++) {
      for (let px = 0; px < g[y].length; px++) {
        if (g[y][px] !== '#') continue;
        for (let s = 0; s < scale; s++) solid[y][x + px * scale + s] = part;
      }
    }
    x += w + (i < letters.length - 1 ? gap : 0);
  }
  const width = x + 1, height = rows + 1; // room for the outline, one cell right and down
  const at = (yy, xx) => (yy >= 0 && yy < rows ? solid[yy][xx] ?? null : null);
  // The outline: the solid shape moved one cell right and down, where it isn't covered.
  const shadow = (yy, xx) => at(yy - 1, xx - 1);
  const edge = (yy, xx) => !!shadow(yy, xx) && !at(yy, xx);
  const cells = [];
  for (let yy = 0; yy < height; yy++) {
    const row = [];
    for (let xx = 0; xx < width; xx++) {
      const s = at(yy, xx);
      if (s) { row.push({ ch: '█', part: s }); continue; }
      if (!edge(yy, xx)) { row.push({ ch: ' ', part: null }); continue; }
      // Join to the neighbouring outline cells.
      const joins = (dy, dx) => edge(yy + dy, xx + dx);
      const key = [joins(-1, 0), joins(0, 1), joins(1, 0), joins(0, -1)].map((b) => (b ? 1 : 0)).join('');
      row.push({ ch: LINES[key] ?? ' ', part: shadow(yy, xx) });
    }
    cells.push(row);
  }
  return { width, height, cells };
}

/** The wordmark as text rows, each cell painted with paint(part, ch) (identity when colour is off). */
export function wordmarkLines(paint = (_p, ch) => ch, opts = {}) {
  const { cells } = wordmarkGrid(opts.first, opts.second, opts.scale ?? 2);
  return cells.map((row) => {
    let out = '', run = '', part;
    const flush = () => { if (run) out += part ? paint(part, run) : run; run = ''; };
    for (const cell of row) {
      if (cell.part !== part) { flush(); part = cell.part; }
      run += cell.ch;
    }
    flush();
    return out.replace(/\s+$/, '');
  });
}
