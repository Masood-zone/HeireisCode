// Offline tests for checkpoints (/undo, /rewind), thinking discernment and pasted attachments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hchat-feat-'));
process.env.HEIREIS_CONFIG_DIR = path.join(tmp, 'home'); // must be set before the modules load
process.env.NO_COLOR = '1';

const { runTool } = await import('../src/tools.js');
const cp = await import('../src/checkpoint.js');
const { triage, turnSettings, typedText } = await import('../src/triage.js');
const att = await import('../src/attachments.js');
const { sanitize } = await import('../src/api.js');
const { toAnthropic } = await import('../src/api-anthropic.js');

// The tools print permission boxes; keep the test output clean.
const quiet = async (fn) => {
  const w = process.stdout.write;
  process.stdout.write = (s) => (/^(✔|✖|ℹ|▶|#|TAP)/.test(String(s)) ? w.call(process.stdout, s) : true);
  try { return await fn(); } finally { process.stdout.write = w; }
};

function project() {
  const dir = fs.mkdtempSync(path.join(tmp, 'p-'));
  const session = { cwd: dir };
  const ctx = { cwd: dir, session, permissions: { mode: 'auto', allow: new Set(), deny: new Set() }, ask: async () => '1' };
  const read = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
  const exists = (p) => fs.existsSync(path.join(dir, p));
  return { dir, session, ctx, read, exists };
}

// ── Checkpoints ─────────────────────────────────────────────────────────────

test('checkpoint: undo puts edited files back and removes created ones', async () => {
  const p = project();
  fs.writeFileSync(path.join(p.dir, 'a.css'), '.btn { color: red; }\n');
  cp.beginTurn(p.session, 'make the button blue');
  await quiet(() => runTool('edit_file', { path: 'a.css', old_text: 'red', new_text: 'blue' }, p.ctx));
  await quiet(() => runTool('write_file', { path: 'new/b.js', content: 'x' }, p.ctx));
  await quiet(() => runTool('edit_file', { path: 'a.css', old_text: 'blue', new_text: 'navy' }, p.ctx));
  cp.endTurn(p.session);
  assert.equal(p.read('a.css'), '.btn { color: navy; }\n');

  const turns = cp.listTurns(p.session);
  assert.equal(turns.length, 1);
  assert.equal(turns[0].label, 'make the button blue');
  assert.deepEqual(turns[0].files.sort(), ['a.css', path.join('new', 'b.js')].sort());

  const r = cp.undoLast(p.session);
  assert.deepEqual(r.conflicts, []);
  assert.equal(p.read('a.css'), '.btn { color: red; }\n'); // the state before the turn, not the middle edit
  assert.equal(p.exists('new/b.js'), false);
  assert.equal(r.turns, 1);
  assert.equal(cp.listTurns(p.session).length, 0);
});

test('checkpoint: rewind undoes a turn and everything after it, newest first', async () => {
  const p = project();
  fs.writeFileSync(path.join(p.dir, 'f.txt'), 'v0');
  for (const v of ['v1', 'v2', 'v3']) {
    cp.beginTurn(p.session, `to ${v}`);
    await quiet(() => runTool('write_file', { path: 'f.txt', content: v }, p.ctx));
    cp.endTurn(p.session);
  }
  cp.beginTurn(p.session, 'just a question'); // a turn with no changes is not listed
  cp.endTurn(p.session);
  const turns = cp.listTurns(p.session);
  assert.deepEqual(turns.map((t) => t.label), ['to v3', 'to v2', 'to v1']);
  cp.undoFrom(p.session, turns[1].id); // back to before "to v2"
  assert.equal(p.read('f.txt'), 'v1');
  assert.deepEqual(cp.listTurns(p.session).map((t) => t.label), ['to v1']);
});

test('checkpoint: a file changed by someone else after the agent is reported, and kept unless forced', async () => {
  const p = project();
  fs.writeFileSync(path.join(p.dir, 'x.txt'), 'original');
  cp.beginTurn(p.session, 'edit x');
  await quiet(() => runTool('write_file', { path: 'x.txt', content: 'agent' }, p.ctx));
  cp.endTurn(p.session);
  fs.writeFileSync(path.join(p.dir, 'x.txt'), 'user edit');
  const id = cp.listTurns(p.session)[0].id;
  const r = cp.undoFrom(p.session, id);
  assert.equal(r.conflicts.length, 1);
  assert.equal(p.read('x.txt'), 'user edit'); // nothing touched
  cp.undoFrom(p.session, id, { force: true });
  assert.equal(p.read('x.txt'), 'original');
});

test('checkpoint: moves are reversed, including an edit made after the move', async () => {
  const p = project();
  fs.mkdirSync(path.join(p.dir, 'src'));
  fs.writeFileSync(path.join(p.dir, 'src', 'old.js'), 'export const a = 1;\n');
  cp.beginTurn(p.session, 'rename');
  await quiet(() => runTool('move_file', { from: 'src/old.js', to: 'lib/new.js' }, p.ctx));
  await quiet(() => runTool('edit_file', { path: 'lib/new.js', old_text: '1', new_text: '2' }, p.ctx));
  cp.endTurn(p.session);
  assert.equal(p.exists('src/old.js'), false);
  const r = cp.undoLast(p.session);
  assert.deepEqual(r.conflicts, []);
  assert.equal(p.read('src/old.js'), 'export const a = 1;\n');
  assert.equal(p.exists('lib/new.js'), false);
});

test('checkpoint: denied writes are not recorded', async () => {
  const p = project();
  const ctx = { ...p.ctx, permissions: { mode: 'manual', allow: new Set(), deny: new Set() }, ask: async () => '3' };
  cp.beginTurn(p.session, 'try');
  await quiet(() => runTool('write_file', { path: 'no.txt', content: 'x' }, ctx));
  cp.endTurn(p.session);
  assert.equal(p.exists('no.txt'), false);
  assert.equal(cp.listTurns(p.session).length, 0);
});

// ── Thinking discernment ────────────────────────────────────────────────────

test('triage: small, clear edits are simple; open-ended work is not', () => {
  const simple = [
    'change the color of the submit button to blue',
    'make the header text bold',
    'rename getUser to fetchUser in users.js',
    'set the timeout to 30 seconds',
    'please fix the typo in the README title',
    'add a margin of 8px to .card in @src/styles.css',
  ];
  const normal = [
    'why is the login page slow?',
    'refactor the auth module to use services',
    'build a landing page with a pricing section',
    'the tests fail after my last change, fix them',
    'change the color of every button across the whole app',
    'add a dark mode toggle, store it in local storage and then sync it with the server settings',
    'what does this function do',
    'hello',
  ];
  for (const t of simple) assert.equal(triage(t).level, 'simple', t);
  for (const t of normal) assert.equal(triage(t).level, 'normal', t);
  assert.equal(triage('think hard about the cache design').level, 'deep');
  assert.equal(triage('ultrathink: change the button colour').level, 'deep');
});

test('triage: attached files and notes do not count as typed text', () => {
  const content = 'make the button blue\n\n<file path="a.css">\n' + 'x\n'.repeat(500) + '</file>\n\n<system-note>\nmode\n</system-note>';
  assert.equal(typedText(content), 'make the button blue');
  assert.equal(triage(content).level, 'simple');
});

test('turnSettings: simple turns drop thinking for the first steps; auto off keeps the session setting', () => {
  const s = { thinking: true, effort: 'medium', autoThinking: true };
  assert.deepEqual(turnSettings(s, 'simple', 0), { thinking: false, effort: 'low' });
  assert.deepEqual(turnSettings(s, 'simple', 10), { thinking: true, effort: 'medium' });
  assert.deepEqual(turnSettings(s, 'normal', 0), { thinking: true, effort: 'medium' });
  assert.deepEqual(turnSettings(s, 'deep', 0), { thinking: true, effort: 'high' });
  assert.deepEqual(turnSettings({ ...s, autoThinking: false }, 'simple', 0), { thinking: true, effort: 'medium' });
});

// ── Attachments ─────────────────────────────────────────────────────────────

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

test('attachments: dropped paths are recognised (quoted, spaced, file://), text is not', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'drop-'));
  const img = path.join(dir, 'my shot.png');
  const doc = path.join(dir, 'notes.txt');
  fs.writeFileSync(img, PNG);
  fs.writeFileSync(doc, 'hello');
  assert.deepEqual(att.pastedFiles(`"${img}"`), [img]);
  assert.deepEqual(att.pastedFiles(`'${img}' "${doc}"`), [img, doc]);
  assert.deepEqual(att.pastedFiles(new URL(`file:///${img.replace(/\\/g, '/').replace(/^\//, '')}`).href), [img]);
  assert.equal(att.pastedFiles('hello world'), null);
  assert.equal(att.pastedFiles(`see ${doc}`), null);
  assert.equal(att.pastedFiles(path.join(dir, 'missing.png')), null);
});

test('attachments: chips expand to images, file contents and pasted text', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'chips-'));
  const img = path.join(dir, 'a.png');
  const doc = path.join(dir, 'b.txt');
  fs.writeFileSync(img, PNG);
  fs.writeFileSync(doc, 'file body');
  const list = [att.fileAttachment(img), att.fileAttachment(doc), { kind: 'paste', text: 'line 1\nline 2\nline 3' }];
  const labels = list.map((a, i) => att.chipLabel(a, i + 1));
  assert.deepEqual(labels, ['[Image #1]', '[File #2 b.txt]', '[Pasted text #3 +3 lines]']);
  const r = att.expandChips(`look at ${labels[0]} and ${labels[1]}: ${labels[2]}`, list, dir);
  assert.deepEqual(r.images, [{ path: img, mime: 'image/png' }]);
  assert.match(r.text, /look at \[Image #1\] and \[File #2 b\.txt\]: line 1\nline 2\nline 3/);
  assert.match(r.text, /<file path="b\.txt">\nfile body\n<\/file>/);
  // A chip the user deleted is not sent.
  assert.deepEqual(att.expandChips('nothing here', list, dir).images, []);
});

test('attachments: large files attach; the message total is capped at 16 GB', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'big-'));
  const img = path.join(dir, 'big.png');
  const doc = path.join(dir, 'big.txt');
  fs.writeFileSync(img, Buffer.alloc(6 * 1024 * 1024)); // over the old 5 MB image limit
  fs.writeFileSync(doc, 'x'.repeat(300_000)); // over the old 200 KB file limit
  const a = att.fileAttachment(img);
  const b = att.fileAttachment(doc, a.size);
  assert.equal(a.kind, 'image');
  assert.equal(b.kind, 'file');
  assert.equal(att.attachedBytes([a, b, { kind: 'paste', text: 'x' }]), a.size + b.size);
  assert.equal(att.MAX_ATTACHMENT_BYTES, 16 * 1024 ** 3);
  assert.match(att.fileAttachment(doc, att.MAX_ATTACHMENT_BYTES).error, /past 16\.0 GB/);
});

test('attachments: vision models get image parts; others get a note; Anthropic gets image blocks', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'send-'));
  const img = path.join(dir, 'a.png');
  fs.writeFileSync(img, PNG);
  const msgs = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'what is this', images: [{ path: img, mime: 'image/png' }] }];
  const withVision = sanitize(msgs, { vision: true })[1];
  assert.equal(withVision.images, undefined);
  assert.equal(withVision.content[0].text, 'what is this');
  assert.match(withVision.content[1].image_url.url, /^data:image\/png;base64,iVBORw0K/);
  const without = sanitize(msgs, { vision: false })[1];
  assert.equal(typeof without.content, 'string');
  assert.match(without.content, /can't read images/);
  const a = toAnthropic(msgs).messages[0];
  assert.equal(a.content[1].type, 'image');
  assert.equal(a.content[1].source.media_type, 'image/png');
});

test('supportsVision: every model unless its modelOptions say vision: false', () => {
  assert.equal(att.supportsVision({ id: 'nvidia', type: 'nvidia' }, 'qwen/qwen4-35b-a3b'), true);
  assert.equal(att.supportsVision({ id: 'anthropic', type: 'anthropic' }, 'claude-sonnet-5-5'), true);
  assert.equal(att.supportsVision({ id: 'x', type: 'nvidia', modelOptions: { m: { vision: false } } }, 'other'), true);
  assert.equal(att.supportsVision({ id: 'x', type: 'nvidia', modelOptions: { m: { vision: false } } }, 'm'), false);
});
