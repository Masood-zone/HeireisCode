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
