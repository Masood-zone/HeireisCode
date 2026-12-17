// Attach any file (src/files.js): each kind is recognised and turned into what the model can use.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makePdf, makeDocx, makeXlsx, makePptx, makeZip } from './fixtures/office.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hchat-files-'));
process.env.HEIREIS_CONFIG_DIR = path.join(tmp, 'home');
const { inspectFile, attachmentBlock, detectKind, nativePdf, INLINE_CHARS } = await import('../src/files.js');
const { sanitize } = await import('../src/api.js');
const { toAnthropic } = await import('../src/api-anthropic.js');

const put = (name, data) => { const f = path.join(tmp, name); fs.writeFileSync(f, data); return f; };

test('PDF: text page by page, a note for scanned ones', async () => {
  const f = put('report.pdf', makePdf(['Quarterly revenue grew', 'Costs fell by ten percent']));
  const r = await inspectFile(f);
  assert.equal(r.kind, 'pdf');
  assert.equal(r.pages, 2);
  assert.match(r.info, /^2 pages · /);
  assert.match(r.text, /--- Page 1 ---\nQuarterly revenue grew/);
  assert.match(r.text, /--- Page 2 ---\nCosts fell by ten percent/);
  assert.equal(fs.readFileSync(r.textPath, 'utf8'), r.text);
  assert.equal(r.note, null);
  const scanned = await inspectFile(put('scan.pdf', makePdf([''])));
  assert.match(scanned.note, /scanned/);
});

test('Word, Excel and PowerPoint files become text', async () => {
  const doc = await inspectFile(put('spec.docx', makeDocx(['Login flow', 'Users sign in with email & password.'])));
  assert.equal(doc.kind, 'docx');
  assert.match(doc.text, /Login flow/);
  assert.match(doc.text, /email & password\./);

  const xls = await inspectFile(put('prices.xlsx', makeXlsx({ Prices: [['Item', 'Price'], ['Tea', 3.5], ['Cake <big>', 4]], Notes: [['ok']] })));
  assert.equal(xls.kind, 'xlsx');
  assert.equal(xls.sheets, 2);
  assert.match(xls.text, /## Sheet: Prices \(3 rows\)\nItem\tPrice\nTea\t3\.5\nCake <big>\t4/);
  assert.match(xls.text, /## Sheet: Notes/);

  const ppt = await inspectFile(put('deck.pptx', makePptx([['Roadmap', 'Q1: agents'], ['Thanks']])));
  assert.equal(ppt.kind, 'pptx');
  assert.match(ppt.text, /## Slide 1\nRoadmap\nQ1: agents\n\n## Slide 2\nThanks/);
});

test('zip archives are listed; text inline; audio, video and binaries by path only', async () => {
  const z = await inspectFile(put('site.zip', makeZip({ 'index.html': '<h1>hi</h1>', 'css/site.css': 'body{}' })));
  assert.equal(z.kind, 'zip');
  assert.match(z.text, /index\.html/);
  assert.match(z.text, /css\/site\.css/);

  const csv = await inspectFile(put('data.csv', 'a,b\n1,2\n'));
  assert.equal(csv.kind, 'text');
  assert.equal(csv.text, 'a,b\n1,2\n');

  const mp3 = put('voice.mp3', Buffer.from([0x49, 0x44, 0x33, 0, 0, 1, 2]));
  assert.equal(detectKind(mp3), 'audio');
  const mp4 = put('demo.mp4', Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]));
  const vid = await inspectFile(mp4);
  assert.equal(vid.kind, 'video');
  assert.equal(vid.text, null);
  const block = attachmentBlock({ ...vid, name: 'demo.mp4', path: mp4 });
  assert.match(block, /^<attachment name="demo\.mp4" kind="video" size="8 B" path="[^"]+demo\.mp4"/);
  assert.match(block, /^\(a video file: its content is not included/m);
  assert.equal(detectKind(put('blob.bin', Buffer.from([0, 1, 2, 0, 255]))), 'binary');
  assert.equal(detectKind(put('shot.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))), 'image');
});

test('long text: the start goes inline and the rest is read from the saved file', async () => {
  const big = 'x'.repeat(INLINE_CHARS + 500);
  const f = put('big.txt', big);
  const r = await inspectFile(f);
  const block = attachmentBlock({ ...r, name: 'big.txt', path: f });
  assert.ok(block.length < INLINE_CHARS + 1000);
  assert.match(block, new RegExp(`read the rest from ${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} with read_file`));
});

test('Claude gets PDFs as documents; other models get the extracted text', async () => {
  const f = put('paper.pdf', makePdf(['Attention is all you need']));
  const rec = { ...(await inspectFile(f)), name: 'paper.pdf', path: f };
  assert.equal(nativePdf({ type: 'anthropic' }, rec), true);
  assert.equal(nativePdf({ type: 'nvidia' }, rec), false);
  assert.match(attachmentBlock(rec, { provider: { type: 'anthropic' } }), /sent to you as a PDF document/);
  const msg = { role: 'user', content: 'summarise', documents: [{ path: f, mime: 'application/pdf', textPath: rec.textPath }] };
  const claude = toAnthropic([msg]).messages[0].content;
  assert.equal(claude[1].type, 'document');
  assert.equal(Buffer.from(claude[1].source.data, 'base64').subarray(0, 5).toString(), '%PDF-');
  const other = sanitize([msg])[0];
  assert.ok(!('documents' in other));
  assert.match(other.content, /<document path="[^"]+">\n--- Page 1 ---\nAttention is all you need/);
});

test('terminal: a dropped PDF is read like an upload, its text saved outside the user’s folder', async () => {
  const { fileAttachment, chipLabel, expandChips } = await import('../src/attachments.js');
  const { prepareDroppedFiles, UPLOADS_DIR } = await import('../src/files.js');
  const own = fs.mkdtempSync(path.join(tmp, 'own-'));
  const f = path.join(own, 'invoice.pdf');
  fs.writeFileSync(f, makePdf(['Total due 42 EUR']));
  const list = [fileAttachment(f)];
  assert.equal(await prepareDroppedFiles(list), true);
  const r = expandChips(`check ${chipLabel(list[0], 1)}`, list, own);
  assert.match(r.text, /<attachment name="invoice\.pdf" kind="pdf"[^>]*>\n--- Page 1 ---\nTotal due 42 EUR/);
  assert.match(r.notes[0], /^Attached invoice\.pdf \(1 page/);
  assert.deepEqual(fs.readdirSync(own), ['invoice.pdf']);
  assert.ok(fs.readdirSync(UPLOADS_DIR).some((d) => d.startsWith('cli-')));
});

test('big files: 8 GB uploads by default; large ones are read only as far as needed', async () => {
  const { DEFAULT_MAX_UPLOAD } = await import('../src/server.js');
  assert.equal(DEFAULT_MAX_UPLOAD, 8 * 1024 ** 3);
  const { MAX_EXTRACT_BYTES } = await import('../src/files.js');

  // A 1 GB PDF (sparse, so the test writes almost nothing) is kept but not read.
  const pdf = put('huge.pdf', '%PDF-1.4\n');
  fs.truncateSync(pdf, MAX_EXTRACT_BYTES + 1);
  const r = await inspectFile(pdf);
  assert.equal(r.kind, 'pdf');
  assert.equal(r.text, null);
  assert.match(r.note, /too large to read its text here/);

  // A large text file: only its start goes into the message, the rest is read from the file.
  const log = put('server.log', `${'GET /health 200\n'.repeat(30_000)}`);
  fs.appendFileSync(log, 'x'.repeat(INLINE_CHARS * 5));
  const t = await inspectFile(log);
  assert.equal(t.partial, true);
  assert.equal(t.textPath, log);
  const block = attachmentBlock({ ...t, name: 'server.log', path: log });
  assert.ok(block.length < INLINE_CHARS + 1000);
  assert.match(block, /the first 100,000 characters of a [\d.]+ KB file; read the rest from .*server\.log with read_file/);
});

test('zips are listed without unpacking them', async () => {
  const { zipSync } = await import('fflate');
  // 200 MB of zeros packs into a few hundred KB; listing it must not unpack 200 MB.
  const z = put('zeros.zip', Buffer.from(zipSync({ 'zeros.bin': new Uint8Array(200 * 1024 * 1024) }, { level: 1 })));
  const before = process.memoryUsage().arrayBuffers;
  const r = await inspectFile(z);
  assert.match(r.text, /zeros\.bin {2}\(200\.0 MB\)/);
  assert.ok(process.memoryUsage().arrayBuffers - before < 100 * 1024 * 1024, 'the entry was not unpacked');
});

test('read_file streams very large files instead of loading them', async () => {
  const { runTool, LARGE_FILE_BYTES } = await import('../src/tools.js');
  const dir = fs.mkdtempSync(path.join(tmp, 'large-'));
  const f = path.join(dir, 'big.log');
  const line = 'row 0123456789 abcdefghijklmnopqrstuvwxyz\n';
  const fd = fs.openSync(f, 'w');
  const chunk = line.repeat(100_000);
  let lines = 0;
  while (fs.fstatSync(fd).size <= LARGE_FILE_BYTES) { fs.writeSync(fd, chunk); lines += 100_000; }
  fs.closeSync(fd);
  const ctx = { cwd: dir, permissions: { mode: 'auto', allow: new Set(), deny: new Set() } };
  const r = await runTool('read_file', { path: 'big.log', offset: 1_000_000, limit: 3 }, ctx);
  assert.ok(!r.isError, r.result);
  assert.match(r.result, /^1000000\trow 0123456789/);
  assert.match(r.result, /\n1000002\trow/);
  assert.match(r.result, /showing lines 1000000-1000002 of a \d+ MB file; read on with offset 1000003/);
  const past = await runTool('read_file', { path: 'big.log', offset: lines + 10 }, ctx);
  assert.match(past.result, /past the end of the file/);
});
