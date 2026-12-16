// Raw terminal input → events, for full-screen mode. Handles text (UTF-8), control keys,
// CSI/SS3 sequences (arrows, Home/End, PgUp/PgDn, Delete, Shift+Tab, F-keys), Alt+key,
// Shift+Enter (CSI u and xterm modifyOtherKeys), bracketed paste and SGR mouse wheel reports.
//
// Events: { type: 'key', name, ch?, ctrl, meta, shift }
//         { type: 'paste', text }
//         { type: 'wheel', dir: -1 | 1, x, y }       (up is -1)

const CSI_NAMES = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end', Z: 'tab', P: 'f1', Q: 'f2', R: 'f3', S: 'f4' };
const TILDE_NAMES = { 1: 'home', 2: 'insert', 3: 'delete', 4: 'end', 5: 'pageup', 6: 'pagedown', 7: 'home', 8: 'end' };

/** Modifier bits from a CSI parameter (1 + shift·1 + alt·2 + ctrl·4). */
const mods = (m) => {
  const n = Math.max(0, (parseInt(m, 10) || 1) - 1);
  return { shift: !!(n & 1), meta: !!(n & 2), ctrl: !!(n & 4) };
};

export function createKeyParser(onEvent) {
  let buf = '';
  let paste = null; // text collected inside a bracketed paste
  let escTimer = null;

  const key = (name, extra = {}) => onEvent({ type: 'key', name, ctrl: false, meta: false, shift: false, ...extra });

  const plainChar = (ch, meta = false) => {
    const code = ch.codePointAt(0);
    if (code === 13) return key('return', { meta });
    if (code === 9) return key('tab', { meta });
    if (code === 127 || code === 8) return key('backspace', { meta });
    if (code === 27) return key('escape', { meta });
    if (code === 0) return key('space', { ctrl: true, meta });
    if (code < 32) return key(String.fromCharCode(code + 96), { ctrl: true, meta }); // Ctrl+A … Ctrl+Z (Ctrl+J is a line feed)
    const upper = ch !== ch.toLowerCase();
    return key(ch.toLowerCase(), { ch, meta, shift: upper });
  };

  /** Parse as much of buf as possible; leave an unfinished sequence in it. */
  const drain = (final = false) => {
    while (buf.length) {
      if (paste !== null) {
        const end = buf.indexOf('\x1b[201~');
        if (end === -1) { paste += buf; buf = ''; return; }
        paste += buf.slice(0, end);
        buf = buf.slice(end + 6);
        onEvent({ type: 'paste', text: paste.replace(/\r\n?/g, '\n') });
        paste = null;
        continue;
      }
      if (buf[0] !== '\x1b') {
        // A run of plain text comes as single characters (the editor inserts each).
        const ch = String.fromCodePoint(buf.codePointAt(0));
        buf = buf.slice(ch.length);
        plainChar(ch);
        continue;
      }
      if (buf.length === 1) {
        if (!final) return; // a lone Esc, or the start of a sequence still arriving
        buf = '';
        key('escape');
        continue;
      }
      if (buf[1] === '[') {
        // Mouse (SGR): ESC [ < b ; x ; y M|m
        const mouse = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(buf);
        if (mouse) {
          buf = buf.slice(mouse[0].length);
          const b = Number(mouse[1]);
          if (b === 64 || b === 65) onEvent({ type: 'wheel', dir: b === 64 ? -1 : 1, x: Number(mouse[2]) - 1, y: Number(mouse[3]) - 1 });
          continue;
        }
        const m = /^\x1b\[([0-9;:?<>]*)([ -/]*)([@-~])/.exec(buf);
        if (!m) { if (!final && buf.length < 32) return; buf = buf.slice(2); continue; }
        buf = buf.slice(m[0].length);
        const [, params, , fin] = m;
        if (params === '200' && fin === '~') { paste = ''; continue; }
        const p = params.split(';');
        if (fin === '~') {
          if (p[0] === '27' && p[2] === '13') { key('enter', mods(p[1])); continue; } // modifyOtherKeys Enter with modifiers
          const name = TILDE_NAMES[p[0]];
          if (name) key(name, mods(p[1]));
          continue;
        }
        if (fin === 'u') { // CSI u: ESC [ code ; mods u
          const code = Number(p[0]);
          const md = mods(p[1]);
          if (code === 13) key(md.shift || md.meta || md.ctrl ? 'enter' : 'return', md);
          else if (code === 27) key('escape', md);
          else if (code === 9) key('tab', md);
          else if (code === 127) key('backspace', md);
          else key(String.fromCodePoint(code).toLowerCase(), { ...md, ch: md.ctrl ? undefined : String.fromCodePoint(code) });
          continue;
        }
        if (fin === 'Z') { key('tab', { shift: true }); continue; }
        if (CSI_NAMES[fin]) { key(CSI_NAMES[fin], mods(p[1])); continue; }
        continue; // something we don't use (focus reports, …)
      }
      if (buf[1] === 'O') { // SS3: ESC O A …
        if (buf.length < 3) { if (!final) return; buf = buf.slice(2); continue; }
        const name = CSI_NAMES[buf[2]];
        buf = buf.slice(3);
        if (name) key(name);
        continue;
      }
      // Alt+key: ESC followed by a character.
      const ch = String.fromCodePoint(buf.codePointAt(1));
      buf = buf.slice(1 + ch.length);
      if (ch === '\r') { key('enter', { meta: true }); continue; }
      plainChar(ch, true);
    }
  };

  return {
    /** Feed raw input (a string). */
    feed(data) {
      buf += data;
      if (escTimer) { clearTimeout(escTimer); escTimer = null; }
      drain(false);
      // A lone Esc is only known once nothing follows it for a moment.
      if (buf) escTimer = setTimeout(() => { escTimer = null; drain(true); }, 40);
    },
  };
}
