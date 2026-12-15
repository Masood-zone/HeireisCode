// Offline tests for the safety-critical and storage parts. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hchat-test-'));
process.env.HEIREIS_CONFIG_DIR = path.join(tmp, 'home'); // must be set before the modules load
process.env.NO_COLOR = '1';
const project = path.join(tmp, 'project');
fs.mkdirSync(project);

const { runTool } = await import('../src/tools.js');
const { isJsonObject } = await import('../src/api.js');
const { saveSession, listSessions, findSession, loadSession, newSessionId } = await import('../src/sessions.js');
const { loadSettings, saveUserSetting, maskSecrets, merge, USER_SETTINGS } = await import('../src/config.js');
const { fixDanglingToolCalls } = await import('../src/agent.js');

// Hide the permission boxes the tools print, but let the test reporter's own lines through.
const quiet = async (fn) => {
  const w = process.stdout.write;
  process.stdout.write = (s, ...rest) => (/[╭│╰⎿]|^\s*$/.test(String(s)) ? true : w.call(process.stdout, s, ...rest));
  try { return await fn(); } finally { process.stdout.write = w; }
};
const ctx = (answers = []) => ({ cwd: project, ask: async () => answers.shift() ?? '1' });

test('refuses paths outside the project', async () => {
  for (const p of ['../outside.txt', '..\\x', path.join(tmp, 'elsewhere.txt')]) {
    const r = await runTool('write_file', { path: p, content: 'x' }, ctx());
    assert.equal(r.isError, true, p);
    assert.match(r.result, /outside the project/);
  }
});

test('refuses to read or write .env files', async () => {
  fs.writeFileSync(path.join(project, '.env'), 'SECRET=1');
  for (const [tool, args] of [['read_file', { path: '.env' }], ['write_file', { path: '.env.local', content: 'x' }]]) {
    const r = await runTool(tool, args, ctx());
    assert.match(r.result, /off limits/);
  }
  const s = await runTool('search', { pattern: 'SECRET' }, ctx());
  assert.equal(s.result, 'No matches.');
});

test('write, append, edit and read a file', async () => {
  await quiet(() => runTool('write_file', { path: 'a/b.txt', content: 'one\ntwo' }, ctx()));
  await quiet(() => runTool('append_file', { path: 'a/b.txt', content: 'three' }, ctx()));
  const e = await quiet(() => runTool('edit_file', { path: 'a/b.txt', old_text: 'two', new_text: 'TWO' }, ctx()));
  assert.ok(!e.isError, e.result);
  assert.equal(fs.readFileSync(path.join(project, 'a/b.txt'), 'utf8'), 'one\nTWO\nthree');
  const r = await runTool('read_file', { path: 'a/b.txt' }, ctx());
  assert.match(r.result, /2\tTWO/);
});

test('edit_file rejects ambiguous or missing text', async () => {
  fs.writeFileSync(path.join(project, 'dup.txt'), 'x\nx\n');
  const amb = await runTool('edit_file', { path: 'dup.txt', old_text: 'x', new_text: 'y' }, ctx());
  assert.match(amb.result, /more than once/);
  const miss = await runTool('edit_file', { path: 'dup.txt', old_text: 'zzz', new_text: 'y' }, ctx());
  assert.match(miss.result, /not found/);
});

test('denied permission leaves the file untouched and stops the turn', async () => {
  const r = await quiet(() => runTool('write_file', { path: 'denied.txt', content: 'x' }, ctx(['3', ''])));
  assert.equal(r.stopTurn, true);
  assert.equal(fs.existsSync(path.join(project, 'denied.txt')), false);
});

test('isJsonObject spots cut-off tool arguments', () => {
  assert.equal(isJsonObject('{"path":"a"}'), true);
  assert.equal(isJsonObject('{"path":"a'), false);
  assert.equal(isJsonObject('[1]'), false);
});

test('fixDanglingToolCalls answers every unanswered call', () => {
  const msgs = [{ role: 'user', content: 'hi' }, { role: 'assistant', content: '', tool_calls: [{ id: 'a' }, { id: 'b' }] }, { role: 'tool', tool_call_id: 'a', content: 'ok' }];
  fixDanglingToolCalls(msgs);
  assert.deepEqual(msgs.filter((m) => m.role === 'tool').map((m) => m.tool_call_id), ['a', 'b']);
});

test('sessions save, list, find by short id and load', () => {
  const s = { id: newSessionId(), created: new Date().toISOString(), cwd: project, model: 'm', thinking: true,
    messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'build a site' }] };
  saveSession(s);
  const list = listSessions(project);
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'build a site');
  const found = findSession(s.id.slice(-6), path.join(tmp, 'some-other-folder'));
  assert.equal(found.id, s.id);
  assert.equal(path.resolve(found.cwd), path.resolve(project));
  assert.equal(loadSession(project, s.id).messages[0].content, 'build a site'); // system prompt not stored
  assert.match(findSession('nope', project).error, /No saved session/);
});

test('settings: user + project files merge, project wins, arrays concatenate', () => {
  saveUserSetting('model', 'user-model');
  saveUserSetting('permissions', { allow: ['read_file'] });
  fs.mkdirSync(path.join(project, '.heireischat'), { recursive: true });
  fs.writeFileSync(path.join(project, '.heireischat', 'settings.json'), JSON.stringify({ model: 'project-model', permissions: { allow: ['search'] } }));
  const st = loadSettings(project);
  assert.equal(st.model, 'project-model');
  assert.deepEqual(st.permissions.allow, ['read_file', 'search']);
  assert.equal(st._sources[0], USER_SETTINGS);
  saveUserSetting('model', undefined);
  assert.equal(loadSettings(path.join(tmp, 'elsewhere')).model, undefined);
});

test('settings: merge and secret masking', () => {
  assert.deepEqual(merge({ a: { b: 1 }, l: [1] }, { a: { c: 2 }, l: [2] }), { a: { b: 1, c: 2 }, l: [1, 2] });
  const m = maskSecrets({ apiKey: 'nvapi-abcdef1234', providers: { groq: { token: 'secret-9999', keyEnv: 'GROQ_API_KEY' } } });
  assert.equal(m.apiKey, '••••1234');
  assert.equal(m.providers.groq.token, '••••9999');
  assert.equal(m.providers.groq.keyEnv, 'GROQ_API_KEY'); // names of env vars are not secrets
});

test('slash suggestions: prefix matches first, descriptions only from 3 letters', async () => {
  const { rankSuggestions } = await import('../src/suggest.js');
  const items = [
    { name: 'help', desc: 'all commands' },
    { name: 'memory', desc: 'show memory files' },
    { name: 'model', desc: 'pick the model' },
    { name: 'commands', desc: 'list custom commands' },
  ];
  assert.deepEqual(rankSuggestions(items, '').map((i) => i.name), ['help', 'memory', 'model', 'commands']);
  assert.deepEqual(rankSuggestions(items, 'm').map((i) => i.name), ['memory', 'model', 'commands']); // not help
  assert.deepEqual(rankSuggestions(items, 'mod').map((i) => i.name), ['model']);
  assert.deepEqual(rankSuggestions(items, 'custom').map((i) => i.name), ['commands']); // via description
  assert.deepEqual(rankSuggestions(items, 'zzz'), []);
});
