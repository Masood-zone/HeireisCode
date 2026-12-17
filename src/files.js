// Attachments of any kind: work out what a file is and turn it into something the model can use.
//
//   text and code (CSV, JSON, SVG…)  the text, inline up to INLINE_CHARS
//   images (PNG, JPEG, GIF, WebP)     a picture for vision models (attachments.js), a note for others
//   PDF                               Claude: a native PDF document; other models: the text, page by page
//   Word .docx                        the text with headings and lists (mammoth)
//   Excel .xlsx                       each sheet as a table, first MAX_ROWS rows (read from its XML)
//   PowerPoint .pptx                  the text of each slide
//   zip archives                      a listing of what is inside
//   audio, video, anything else       name, type, size and path, so the agent can use its tools on it
//
// Long extracted text is saved next to the file as <file>.txt; the model gets the start of it and the
// path, and pages through the rest with read_file (the uploads folder is a read root, see tools.js).
import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './config.js';
import { imageMime } from './attachments.js';

export const UPLOADS_DIR = path.join(HOME, 'uploads');
/** Extracted text up to this many characters goes into the message; the rest stays in the .txt file. */
export const INLINE_CHARS = 100_000;
/** Rows read per spreadsheet sheet. */
export const MAX_ROWS = 200;
/**
 * PDF and Office files bigger than this are kept but not read (reading means holding the whole file
 * in memory). Text files of any size are read from the start only; zips are listed without unpacking.
 */
export const MAX_EXTRACT_BYTES = 512 * 1024 * 1024;
/** Bytes of a text file read for the message (enough for INLINE_CHARS characters). */
const TEXT_HEAD_BYTES = INLINE_CHARS * 4;
/** Claude reads PDFs natively up to these limits; bigger ones are sent as text. */
const NATIVE_PDF_BYTES = 32 * 1024 * 1024;
const NATIVE_PDF_PAGES = 100;

const AUDIO = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.flac', '.opus', '.wma', '.aiff']);
const VIDEO = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.wmv', '.flv', '.mpeg', '.mpg']);
const OTHER_IMAGES = new Set(['.heic', '.heif', '.tif', '.tiff', '.bmp', '.ico', '.avif', '.psd', '.raw']);
const TEXT_EXT = new Set(['.svg', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.md', '.txt', '.yaml', '.yml', '.log', '.ini', '.toml']);

const MIME = {
  '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.csv': 'text/csv', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.md': 'text/markdown',
};

export const fmtBytes = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

const head = (file, n = 8192) => {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(n); const got = fs.readSync(fd, b, 0, n, 0); return b.subarray(0, got); } finally { fs.closeSync(fd); }
};

/** No NUL bytes, few control characters, and valid UTF-8 (a character cut off at the end is fine). */
function looksLikeText(h) {
  if (!h.length) return true;
  if (h.includes(0)) return false;
  let control = 0;
  for (const b of h) if (b < 0x20 && b !== 9 && b !== 10 && b !== 12 && b !== 13 && b !== 27) control++;
  if (control > h.length / 100) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(h.subarray(0, Math.max(0, h.length - 4))); return true; } catch { return false; }
}

/** What a file is: 'text' | 'image' | 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'zip' | 'audio' | 'video' | 'binary'. */
export function detectKind(file, name = path.basename(file)) {
  const ext = path.extname(name).toLowerCase();
  let h;
  try { h = head(file); } catch { return 'binary'; }
  if (h.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (h[0] === 0x50 && h[1] === 0x4b && (h[2] === 3 || h[2] === 5)) {
    // A zip: Office files are zips with a known folder inside.
    const listing = h.toString('latin1');
    if (ext === '.docx' || /word\//.test(listing)) return 'docx';
    if (ext === '.xlsx' || /xl\//.test(listing)) return 'xlsx';
    if (ext === '.pptx' || /ppt\//.test(listing)) return 'pptx';
    return 'zip';
  }
  // Pictures the models read go by their extension (the browser and the terminal name them so).
  if (imageMime(name)) return 'image';
  if (AUDIO.has(ext)) return 'audio';
  if (VIDEO.has(ext)) return 'video';
  if (OTHER_IMAGES.has(ext)) return 'binary';
  if (TEXT_EXT.has(ext) || looksLikeText(h)) return 'text';
  return 'binary';
}

export const mimeOf = (name, kind) => imageMime(name) ?? MIME[path.extname(name).toLowerCase()] ?? (kind === 'text' ? 'text/plain' : 'application/octet-stream');

// ── Office files: read text out of their XML ────────────────────────────────
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');

/** Unpack only the entries `want(name)` accepts. */
async function unzip(buf, want = () => true) {
  const { unzipSync } = await import('fflate');
  return unzipSync(new Uint8Array(buf), { filter: (f) => want(f.name) });
}
const td = new TextDecoder();
const byNumber = (re) => (a, b) => Number(re.exec(a)?.[1] ?? 0) - Number(re.exec(b)?.[1] ?? 0);

/** Column letters of a cell ref ("BC12") → 0-based index. */
const colIndex = (ref) => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref)?.[0] ?? 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

export async function readXlsx(buf) {
  const z = await unzip(buf, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [];
  const sst = z['xl/sharedStrings.xml'] ? td.decode(z['xl/sharedStrings.xml']) : '';
  for (const si of sst.match(/<si>[\s\S]*?<\/si>/g) ?? []) shared.push(unxml((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('')));
  const wb = z['xl/workbook.xml'] ? td.decode(z['xl/workbook.xml']) : '';
  const names = [...wb.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => unxml(m[1]));
  const files = Object.keys(z).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort(byNumber(/sheet(\d+)/));
  const parts = [];
  files.forEach((f, i) => {
    const xml = td.decode(z[f]);
    const rows = xml.match(/<row\b[\s\S]*?<\/row>/g) ?? [];
    const lines = [];
    for (const row of rows.slice(0, MAX_ROWS)) {
      const cells = [];
      for (const c of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
        const ref = /\br="([A-Z]+)\d+"/.exec(c)?.[1];
        const type = /\bt="(\w+)"/.exec(c)?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c)?.[1];
        let val = '';
        if (type === 's' && v != null) val = shared[Number(v)] ?? '';
        else if (type === 'inlineStr') val = unxml((c.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));
        else if (v != null) val = unxml(v);
        cells[ref ? colIndex(ref) : cells.length] = val.replace(/\t|\r?\n/g, ' ');
      }
      if (cells.some((x) => x)) lines.push(Array.from(cells, (x) => x ?? '').join('\t'));
    }
    const name = names[i] ?? `Sheet${i + 1}`;
    parts.push(`## Sheet: ${name} (${rows.length} row${rows.length === 1 ? '' : 's'}${rows.length > MAX_ROWS ? `, first ${MAX_ROWS} shown` : ''})\n${lines.join('\n')}`);
  });
  return { text: parts.join('\n\n'), sheets: files.length, info: `${files.length} sheet${files.length === 1 ? '' : 's'}` };
}

export async function readPptx(buf) {
  const z = await unzip(buf, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  const slides = Object.keys(z).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort(byNumber(/slide(\d+)/));
  const parts = slides.map((f, i) => {
    const xml = td.decode(z[f]);
    const paras = (xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? [])
      .map((p) => unxml((p.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map((t) => t.slice(5, -6)).join('')))
      .filter((t) => t.trim());
    return `## Slide ${i + 1}\n${paras.join('\n')}`;
  });
  return { text: parts.join('\n\n'), slides: slides.length, info: `${slides.length} slide${slides.length === 1 ? '' : 's'}` };
}

export async function readDocx(buf) {
  const mammoth = (await import('mammoth')).default;
  const r = await mammoth.convertToMarkdown({ buffer: buf });
  // mammoth escapes Markdown characters in plain text; undo the noisiest ones.
  const text = r.value.replace(/\\([.()\-!#*_[\]&<>+])/g, "$1").replace(/\n{3,}/g, '\n\n').trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  return { text, info: `${words.toLocaleString()} words` };
}

export async function readPdf(buf) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = (Array.isArray(text) ? text : [text]).map((t, i) => `--- Page ${i + 1} ---\n${String(t).trim()}`);
  const chars = pages.join('').replace(/--- Page \d+ ---/g, '').trim().length;
  return {
    text: pages.join('\n\n'), pages: totalPages,
    info: `${totalPages} page${totalPages === 1 ? '' : 's'}`,
    note: chars < 3 * totalPages ? 'This PDF has little or no text (it may be scanned images); only the text found is included.' : null,
  };
}

export async function listZip(buf) {
  // Listed from the archive's directory: nothing is unpacked.
  const entries = [];
  const { unzipSync } = await import('fflate');
  unzipSync(new Uint8Array(buf), { filter: (f) => { entries.push([f.name, f.originalSize]); return false; } });
  const names = entries.map(([n]) => n);
  const lines = entries.slice(0, 300).map(([n, size]) => `${n}${n.endsWith('/') ? '' : `  (${fmtBytes(size)})`}`);
  return { text: lines.join('\n') + (names.length > 300 ? `\n… and ${names.length - 300} more` : ''), info: `${names.length} entr${names.length === 1 ? 'y' : 'ies'}` };
}

/**
 * Inspect a saved file: { kind, mime, size, info, text, textPath, note }. text is the full extracted
 * text (null for pictures and binaries); when there is any, it is also written to <file>.txt.
 */
export async function inspectFile(file, name = path.basename(file), { textDir = null } = {}) {
  const size = fs.statSync(file).size;
  const kind = detectKind(file, name);
  const mime = mimeOf(name, kind);
  const base = { kind, mime, size, info: fmtBytes(size), text: null, textPath: null, note: null, pages: null };
  try {
    let r = null;
    if (kind === 'text') {
      if (size <= TEXT_HEAD_BYTES) {
        const text = fs.readFileSync(file, 'utf8');
        r = { text, info: `${text.split('\n').length.toLocaleString()} lines` };
      } else {
        // Too big to send whole: the start, and the model reads on from the file itself.
        const text = head(file, TEXT_HEAD_BYTES).toString('utf8').replace(/\uFFFD+$/, '');
        r = { text, info: 'large text file', partial: true };
      }
    } else if ((kind === 'pdf' || kind === 'docx' || kind === 'xlsx' || kind === 'pptx' || kind === 'zip') && size > MAX_EXTRACT_BYTES) {
      return { ...base, note: `This file is over ${fmtBytes(MAX_EXTRACT_BYTES)}, too large to read its text here; only its path was sent. Use your tools on it if the task needs its contents.` };
    } else if (kind === 'pdf' || kind === 'docx' || kind === 'xlsx' || kind === 'pptx' || kind === 'zip') {
      const buf = fs.readFileSync(file);
      r = kind === 'pdf' ? await readPdf(buf) : kind === 'docx' ? await readDocx(buf) : kind === 'xlsx' ? await readXlsx(buf) : kind === 'pptx' ? await readPptx(buf) : await listZip(buf);
    }
    if (!r) return base;
    const out = { ...base, ...r, info: `${r.info} · ${fmtBytes(size)}` };
    if (kind !== 'text' && out.text) {
      // Next to an uploaded file; for a file of the user's own (dropped in the terminal), in textDir.
      if (textDir) fs.mkdirSync(textDir, { recursive: true });
      out.textPath = textDir ? path.join(textDir, `${name}.txt`) : `${file}.txt`;
      fs.writeFileSync(out.textPath, out.text);
    } else if (kind === 'text') {
      out.textPath = file;
    }
    return out;
  } catch (e) {
    return { ...base, note: `Could not read the contents (${String(e?.message ?? e).slice(0, 160)}); only the path was sent.` };
  }
}

const attr = (v) => String(v).replace(/[\r\n"<>]/g, ' ');

/** Whether a PDF goes to the model as a native document (Claude) rather than as text. */
export const nativePdf = (provider, rec) => provider?.type === 'anthropic' && rec.kind === 'pdf' && rec.size <= NATIVE_PDF_BYTES && (rec.pages ?? 0) <= NATIVE_PDF_PAGES;

/**
 * The <attachment> block for a message. rec: { name, path, kind, size, text, textPath, note, info }.
 * opts.provider decides native PDFs. Images are not included here (they go as pictures).
 */
export function attachmentBlock(rec, { provider } = {}) {
  const head = `<attachment name="${attr(rec.name)}" kind="${rec.kind}" size="${fmtBytes(rec.size)}" path="${attr(rec.path)}"${rec.info ? ` info="${attr(rec.info)}"` : ''}>`;
  let body;
  if (nativePdf(provider, rec)) {
    body = `(sent to you as a PDF document${rec.textPath ? `; its extracted text is also in ${rec.textPath}` : ''})`;
  } else if (rec.text != null && rec.text !== '') {
    const t = rec.text;
    body = rec.partial || t.length > INLINE_CHARS
      ? `${t.slice(0, INLINE_CHARS)}\n… (the first ${Math.min(INLINE_CHARS, t.length).toLocaleString()} characters${rec.partial ? ` of a ${fmtBytes(rec.size)} file` : ` of ${t.length.toLocaleString()}`}; read the rest from ${rec.textPath} with read_file, using offset)`
      : t;
  } else if (rec.kind === 'audio' || rec.kind === 'video' || rec.kind === 'binary' || rec.kind === 'image') {
    body = `(${{ binary: 'a binary', audio: 'an audio', video: 'a video', image: 'an image' }[rec.kind]} file: its content is not included. It is saved at the path above; use your tools on it if the task needs to, for example a command-line tool.)`;
  } else {
    body = '(no text could be extracted)';
  }
  return `${head}\n${rec.note ? `${rec.note}\n` : ''}${body}\n</attachment>`;
}

/** Folder for one upload: ~/.hierieschat/uploads/<id>/. */
export const uploadDir = (id) => path.join(UPLOADS_DIR, id);

/**
 * Terminal: read the dropped files that aren't plain text (PDF, Office, zip, audio, video…) before
 * their chips are expanded; each gets its <attachment> block (a.block). Extracted text is saved
 * under ~/.hierieschat/uploads, never next to the user's file. Returns true if any was read.
 */
export async function prepareDroppedFiles(list) {
  let any = false;
  for (const a of list) {
    if (a.kind !== 'file' || a.block) continue;
    const kind = detectKind(a.path, a.name);
    let size = 0;
    try { size = fs.statSync(a.path).size; } catch { continue; }
    if (kind === 'text' && size <= TEXT_HEAD_BYTES) continue; // small text: attachments.js inlines it
    const rec = await inspectFile(a.path, a.name, { textDir: uploadDir(`cli-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) });
    a.block = attachmentBlock({ ...rec, name: a.name, path: a.path });
    a.info = rec.info;
    any = true;
  }
  return any;
}
