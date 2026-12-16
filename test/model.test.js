// Offline tests for the model client and agent loop, against a local mock of an
// OpenAI-compatible server. Run: npm test
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hchat-model-test-'));
process.env.HEIREIS_CONFIG_DIR = path.join(tmp, 'home');
process.env.NO_COLOR = '1';

const { streamChat, parseTextToolCalls, cachedTokensOf } = await import('../src/api.js');
const { runTurn, fallbackTarget, addUsage, avgTtftMs, avgTokensPerSec } = await import('../src/agent.js');
const { numberedLines, runTool } = await import('../src/tools.js');
const { resultEvent } = await import('../src/print.js');

// ── Mock server ─────────────────────────────────────────────────────────────
// Each request takes the next handler from `script` (the last one repeats).
let script = [];
let hits = 0;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const h = script[Math.min(hits, script.length - 1)];
    hits++;
    h(req, res, body ? JSON.parse(body) : {});
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
after(() => server.close());

const sse = (res, events, { end = true } = {}) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const e of events) res.write(`data: ${JSON.stringify(e)}\n\n`);
  if (end) { res.write('data: [DONE]\n\n'); res.end(); }
};
const textReply = (text, usage = { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 60 } }) => (_q, res) =>
  sse(res, [{ choices: [{ delta: { content: text } }] }, { choices: [{ delta: {}, finish_reason: 'stop' }] }, { choices: [], usage }]);

const provider = (id = 'mock') => ({ id, type: 'openai-compatible', name: `Mock ${id}`, baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'k', available: true });
const reset = (...handlers) => { script = handlers; hits = 0; };
const call = (opts = {}) => streamChat({ provider: provider(), keys: ['k'], model: 'm', messages: [{ role: 'user', content: 'hi' }], maxTokens: 100, ...opts });

// ── streamChat ──────────────────────────────────────────────────────────────
test('streamChat reports cached tokens and timing', async () => {
  reset(textReply('hello'));
  const r = await call();
  assert.equal(r.content, 'hello');
  assert.equal(r.cachedTokens, 60);
  assert.equal(typeof r.timing.ttftMs, 'number');
  assert.equal(r.timing.streamRetries, 0);
});

test('streamChat retries a stream that stalls before any reply', async () => {
  // First request: headers, then silence (never ends). Second: a normal reply.
  reset((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(': keep\n\n'); }, textReply('ok'));
  const retries = [];
  const r = await call({ idleMs: 300, on: { onRetry: (s, why) => retries.push(why) } });
  assert.equal(r.content, 'ok');
  assert.equal(r.timing.streamRetries, 1);
  assert.deepEqual(retries, ['stream stalled']);
});

test('streamChat retries a connection that closes before any reply', async () => {
  reset((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(); }, textReply('second try'));
  const r = await call({ idleMs: 2000 });
  assert.equal(r.content, 'second try');
  assert.equal(r.timing.streamRetries, 1);
});

test('streamChat does not retry once text was shown, and keeps the partial text', async () => {
  reset((_q, res) => sse(res, [{ choices: [{ delta: { content: 'half an ans' } }] }], { end: false }), textReply('never'));
  await assert.rejects(call({ idleMs: 300 }), (e) => {
    assert.match(e.message, /partway through the reply/);
    assert.equal(e.partial, 'half an ans');
    assert.equal(e.status, 0);
    return true;
  });
  assert.equal(hits, 1);
});

test('streamChat gives HTTP errors a status, and busyRetries limits retries', async () => {
  reset((_q, res) => { res.writeHead(503, { 'Retry-After': '0.01' }); res.end('busy'); });
  await assert.rejects(call({ busyRetries: 1 }), (e) => e.status === 503 && /HTTP 503/.test(e.message));
  assert.equal(hits, 2);
});

test('streamChat turns <tool_call> text into tool calls for known tools only', async () => {
  const content = 'Let me look.\n<tool_call>\n{"name": "read_file", "arguments": {"path": "a.js"}}\n</tool_call>';
  reset(textReply(content));
  const tools = [{ type: 'function', function: { name: 'read_file', parameters: {} } }];
  const r = await call({ tools });
  assert.equal(r.textToolCalls, true);
  assert.equal(r.content, 'Let me look.');
  assert.equal(r.toolCalls[0].function.name, 'read_file');
  assert.deepEqual(JSON.parse(r.toolCalls[0].function.arguments), { path: 'a.js' });
});

test('parseTextToolCalls leaves unknown tools, bad JSON and plain text alone', () => {
  const names = new Set(['read_file']);
  for (const text of ['no calls here', '<tool_call>{"name":"rm_rf","arguments":{}}</tool_call>', '<tool_call>{not json}</tool_call>']) {
    const r = parseTextToolCalls(text, names);
    assert.equal(r.calls.length, 0, text);
    assert.equal(r.content, text);
  }
  // Unclosed tag at the end (reply cut off right after the JSON) still counts; string arguments too.
  const r = parseTextToolCalls('<tool_call>{"name":"read_file","arguments":"{\\"path\\":\\"x\\"}"}', names);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].function.arguments, '{"path":"x"}');
});

test('cachedTokensOf understands each provider\'s usage format', () => {
  assert.equal(cachedTokensOf({ prompt_tokens_details: { cached_tokens: 5 } }), 5);
  assert.equal(cachedTokensOf({ prompt_cache_hit_tokens: 7 }), 7);
  assert.equal(cachedTokensOf({ cache_read_input_tokens: 9 }), 9);
  assert.equal(cachedTokensOf(null), 0);
});

// ── Agent loop ──────────────────────────────────────────────────────────────
const makeSession = (settings = {}) => {
  const main = provider('main');
  const backup = provider('backup');
  return {
    cwd: tmp, settings, provider: main, providers: { main, backup }, model: 'm', modelSpec: 'main:m',
    maxTokens: 100, thinking: false, messages: [{ role: 'system', content: 'sys' }],
    permissions: { mode: 'auto', allow: new Set(), deny: new Set() },
  };
};

test('runTurn adds up usage, cache and speed into turn and session totals', async () => {
  reset(textReply('done'));
  const session = makeSession();
  const stats = await runTurn(session, 'go');
  assert.equal(stats.result, 'done');
  assert.equal(stats.inTokens, 100);
  assert.equal(stats.cachedTokens, 60);
  assert.equal(session.totals.requests, 1);
  assert.equal(session.totals.turns, 1);
  const res = resultEvent(session, stats);
  assert.equal(res.usage.cached_input_tokens, 60);
  assert.equal(res.fallback_model, null);
});

test('runTurn switches to the fallback model when the main model is busy', async () => {
  // The mock answers 503 for model "m" and normally for the fallback model "backup-m".
  reset((_q, res, body) => (body.model === 'm' ? (res.writeHead(503, { 'Retry-After': '0.01' }), res.end('busy')) : textReply('from backup')(_q, res)));
  const session = makeSession({ fallbackModel: 'backup:backup-m' });
  const events = [];
  const stats = await runTurn(session, 'go', { emit: (e) => events.push(e) });
  assert.equal(stats.result, 'from backup');
  assert.equal(stats.fallback, 'backup:backup-m');
  assert.equal(session.totals.fallbacks, 1);
  assert.ok(events.some((e) => e.type === 'notice' && /fallback model backup:backup-m/.test(e.text)));
  // The main model stays selected for the next turn.
  assert.equal(session.model, 'm');
});

test('fallbackTarget ignores a missing key, the same model, or no setting', () => {
  const s = makeSession({ fallbackModel: 'main:m' });
  assert.equal(fallbackTarget(s), null);
  assert.equal(fallbackTarget(makeSession()), null);
  const s2 = makeSession({ fallbackModel: 'backup:x' });
  s2.providers.backup.available = false;
  const notices = [];
  assert.equal(fallbackTarget(s2, (e) => notices.push(e)), null);
  assert.equal(notices.length, 1);
});

test('addUsage averages time to first token and speed', () => {
  const t = {};
  addUsage(t, { usage: { prompt_tokens: 10, completion_tokens: 5 }, cachedTokens: 4, timing: { ttftMs: 100, tokensPerSec: 20 } });
  addUsage(t, { usage: { prompt_tokens: 10, completion_tokens: 5 }, timing: { ttftMs: 300, tokensPerSec: null } });
  assert.equal(t.requests, 2);
  assert.equal(t.cachedTokens, 4);
  assert.equal(avgTtftMs(t), 200);
  assert.equal(avgTokensPerSec(t), 20);
});

// ── read_file output budget ─────────────────────────────────────────────────
test('numberedLines stops at a whole line and says where to read on', () => {
  const lines = Array.from({ length: 50 }, (_, i) => `line ${i + 1} ` + 'x'.repeat(40));
  const { body, count } = numberedLines(lines, 1, 2000, 500);
  assert.ok(body.length <= 500);
  assert.ok(count > 0 && count < 50);
  assert.match(body.split('\n').pop(), new RegExp(`^\\s+${count}\\tline ${count} x+$`));
  // A single huge line is shortened rather than dropped.
  const huge = numberedLines(['y'.repeat(5000)], 1, 2000, 500);
  assert.equal(huge.count, 1);
  assert.match(huge.body, /line cut, 5000 chars/);
});

test('read_file on a big file gives the next offset', async () => {
  const project = path.join(tmp, 'proj');
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, 'big.txt'), Array.from({ length: 3000 }, (_, i) => `row ${i + 1} ` + 'z'.repeat(30)).join('\n'));
  const ctx = { cwd: project, permissions: { mode: 'auto', allow: new Set(), deny: new Set() } };
  const r = await runTool('read_file', { path: 'big.txt' }, ctx);
  const m = /showing lines 1-(\d+) of 3000; read on with offset (\d+)/.exec(r.result);
  assert.ok(m, r.result.slice(-200));
  assert.equal(Number(m[2]), Number(m[1]) + 1);
  assert.ok(!/truncated/.test(r.result));
  const next = await runTool('read_file', { path: 'big.txt', offset: Number(m[2]), limit: 2 }, ctx);
  assert.match(next.result, new RegExp(`^\\s+${m[2]}\\trow ${m[2]} `));
  const past = await runTool('read_file', { path: 'big.txt', offset: 5000 }, ctx);
  assert.equal(past.isError, true);
});
