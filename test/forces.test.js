// Cavalry and Infantry (src/forces.js): chain of command, file claims, limits, stopping one agent,
// undo, and the events the front ends draw. The model is a local mock of an OpenAI-compatible server.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hchat-forces-test-'));
process.env.HIERIES_CONFIG_DIR = path.join(tmp, 'home');
process.env.HIERIES_RATE_LEDGER = '0';
process.env.NO_COLOR = '1';
const project = path.join(tmp, 'project');
fs.mkdirSync(project);

const { runTurn } = await import('../src/agent.js');
const { deploy, stopAgent, listAgents, forcesPrompt } = await import('../src/forces.js');
const { loadAgentTypes } = await import('../src/agents.js');
const { runTool } = await import('../src/tools.js');
const { undoLast } = await import('../src/checkpoint.js');

// ── Mock model ──────────────────────────────────────────────────────────────
// brain(body) → { content } | { calls: [[name, args]…] } | { delay, ...reply }
let brain = () => ({ content: 'ok' });
let seq = 0;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', async () => {
    const p = JSON.parse(body);
    const r = await brain(p);
    const send = () => {
      if (res.destroyed) return;
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const delta = r.calls
        ? { tool_calls: r.calls.map(([name, args], i) => ({ index: i, id: `c${++seq}`, function: { name, arguments: JSON.stringify(args) } })) }
        : { content: r.content };
      res.write(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: r.calls ? 'tool_calls' : 'stop' }] })}\n\n`);
      res.end(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 1 } })}\n\ndata: [DONE]\n\n`);
    };
    if (r.delay) setTimeout(send, r.delay); else send();
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}`;

const mk = (id) => ({ id, type: 'openai-compatible', name: id, baseUrl: `${base}/v1`, apiKey: 'k', available: true });
const session = (settings = {}, mode = 'auto') => {
  const main = mk('main');
  const s = {
    cwd: project, settings, provider: main, providers: { main }, model: 'm', modelSpec: 'main:m', maxTokens: 1000,
    contextWindow: 100_000, thinking: false, todos: [], readRoots: [],
    permissions: { mode, allow: new Set(), deny: new Set(), always: new Set() },
    messages: [{ role: 'system', content: 'sys' }],
  };
  s.agentTypes = loadAgentTypes(project, settings);
  return s;
};

const who = (p) => {
  const sys = String(p.messages[0].content);
  if (sys.startsWith('You are a Cavalry general')) return 'cavalry';
  if (sys.startsWith('You are an Infantry soldier')) return 'infantry';
  if (sys.startsWith('You are an Infantry scout')) return 'scout';
  return 'main';
};
const firstUser = (p) => String(p.messages.find((m) => m.role === 'user')?.content ?? '');
const toolNames = (p) => (p.tools ?? []).map((t) => t.function.name);
const answered = (p) => p.messages.filter((m) => m.role === 'tool');

test('chain of command: who gets which tools, and who may send whom', async () => {
  const seen = {};
  brain = (p) => {
    const w = who(p);
    seen[w] = toolNames(p);
    if (w === 'main') return answered(p).length ? { content: 'all done' } : { calls: [['send_cavalry', { description: 'lead it', objective: 'Do the thing.' }]] };
    if (w === 'cavalry') return answered(p).length ? { content: 'cavalry report' } : { calls: [['send_infantry', { description: 'look', prompt: 'Look around.' }]] };
    return { content: 'scout report' };
  };
  const s = session();
  const events = [];
  await runTurn(s, 'go', { emit: (e) => events.push(e) });
  assert.ok(seen.main.includes('send_cavalry') && seen.main.includes('send_infantry'));
  assert.ok(!seen.cavalry.includes('send_cavalry') && seen.cavalry.includes('send_infantry') && seen.cavalry.includes('write_file'));
  assert.ok(!seen.scout.includes('send_infantry') && !seen.scout.includes('send_cavalry') && !seen.scout.includes('write_file') && !seen.scout.includes('run_command'));
  // Events: the Infantry was sent by the Cavalry, and everything inside agents is tagged.
  const starts = events.filter((e) => e.type === 'agent_start');
  assert.deepEqual(starts.map((e) => e.rank), ['cavalry', 'infantry']);
  assert.equal(starts[1].parentId, starts[0].id);
  assert.ok(events.filter((e) => e.type === 'agent_end').every((e) => e.state === 'done'));
  assert.ok(events.some((e) => e.type === 'tool_use' && e.name === 'send_infantry' && e.agent?.id === starts[0].id));
  assert.ok(events.some((e) => e.type === 'tool_use' && e.name === 'send_cavalry' && !e.agent));
  assert.equal(s.messages.at(-1).content, 'all done');
  assert.match(s.messages.find((m) => m.role === 'tool').content, /cavalry report/);

  // Direct calls that break the chain are refused.
  const inf = { ...session(), rank: 'infantry', agentId: 'infantry-x' };
  assert.match((await deploy(inf, 'infantry', { description: 'x', prompt: 'y' })).result, /cannot send/);
  const cav = { ...session(), rank: 'cavalry', agentId: 'cavalry-x' };
  assert.match((await deploy(cav, 'cavalry', { description: 'x', objective: 'y' })).result, /only Infantry/);
});

test('Infantry writers work in parallel on their own files; claims, reports and /undo', async () => {
  fs.writeFileSync(path.join(project, 'a.txt'), 'a0');
  fs.writeFileSync(path.join(project, 'b.txt'), 'b0');
  let active = 0, maxActive = 0;
  brain = async (p) => {
    const w = who(p);
    if (w === 'main') {
      return answered(p).length ? { content: 'both done' } : { calls: [
        ['send_infantry', { description: 'edit a', prompt: 'Write A into a.txt', access: 'write', files: ['a.txt'] }],
        ['send_infantry', { description: 'edit b', prompt: 'Write B into b.txt', access: 'write', files: ['b.txt'] }],
      ] };
    }
    const mine = firstUser(p).includes('a.txt') ? 'a' : 'b';
    const done = answered(p);
    if (!done.length) {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 80));
      active--;
      // Try to write the other soldier's file first: refused.
      return { calls: [['write_file', { path: mine === 'a' ? 'b.txt' : 'a.txt', content: 'stolen' }]] };
    }
    if (done.length === 1) {
      assert.match(done[0].content, /assigned to Infantry|not one of the files/);
      return { calls: [['write_file', { path: `${mine}.txt`, content: mine.toUpperCase() }]] };
    }
    return { content: `wrote ${mine}.txt` };
  };
  const s = session();
  const events = [];
  await runTurn(s, 'edit both', { emit: (e) => events.push(e) });
  assert.equal(maxActive, 2, 'the two soldiers worked at the same time');
  assert.equal(fs.readFileSync(path.join(project, 'a.txt'), 'utf8'), 'A');
  assert.equal(fs.readFileSync(path.join(project, 'b.txt'), 'utf8'), 'B');
  const ends = events.filter((e) => e.type === 'agent_end');
  assert.deepEqual(ends.map((e) => e.changedFiles).flat().sort(), ['a.txt', 'b.txt']);
  assert.ok(s.messages.filter((m) => m.role === 'tool').every((m) => /Files changed: [ab]\.txt/.test(m.content)));
  // Claims are released when the soldiers finish.
  assert.equal(s.claims.size, 0);
  // /undo puts back what the soldiers changed.
  assert.ok(undoLast(s), 'the turn was recorded');
  assert.equal(fs.readFileSync(path.join(project, 'a.txt'), 'utf8'), 'a0');
  assert.equal(fs.readFileSync(path.join(project, 'b.txt'), 'utf8'), 'b0');
});

test('a file already assigned to a working soldier cannot be given to another, nor changed by the main session', async () => {
  fs.writeFileSync(path.join(project, 'c.txt'), 'c0');
  let release;
  const gate = new Promise((r) => { release = r; });
  brain = async (p) => {
    if (who(p) === 'infantry') { if (!answered(p).length) await gate; return { content: 'done' }; }
    return { content: 'x' };
  };
  const s = session();
  const first = deploy(s, 'infantry', { description: 'owner', prompt: 'own c', access: 'write', files: ['c.txt'] }, {});
  await new Promise((r) => setTimeout(r, 30));
  const second = await deploy(s, 'infantry', { description: 'thief', prompt: 'also c', access: 'write', files: ['.'] }, {});
  assert.equal(second.isError, true);
  assert.match(second.result, /already belongs to Infantry "owner"/);
  const write = await runTool('write_file', { path: 'c.txt', content: 'main' }, { cwd: project, session: s, permissions: s.permissions });
  assert.equal(write.isError, true);
  assert.match(write.result, /assigned to Infantry "owner"/);
  release();
  await first;
  const ok = await runTool('write_file', { path: 'c.txt', content: 'main' }, { cwd: project, session: s, permissions: s.permissions });
  assert.ok(!ok.isError, ok.result);
});

test('limits: soldiers beyond maxInfantry wait their turn, and maxAgentsPerTurn caps a turn', async () => {
  let active = 0, maxActive = 0;
  brain = async (p) => {
    if (who(p) === 'main') {
      return answered(p).length ? { content: 'done' } : { calls: [1, 2, 3].map((i) => ['send_infantry', { description: `scout ${i}`, prompt: `Question ${i}` }]) };
    }
    active++; maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 40));
    active--;
    return { content: 'report' };
  };
  const s = session({ maxInfantry: 1, maxAgentsPerTurn: 2 });
  const events = [];
  await runTurn(s, 'ask three', { emit: (e) => events.push(e) });
  assert.equal(maxActive, 1);
  assert.ok(events.some((e) => e.type === 'agent_start'));
  const results = s.messages.filter((m) => m.role === 'tool').map((m) => m.content);
  assert.equal(results.filter((r) => r === 'report').length, 2);
  assert.match(results[2], /limit is 2/);
});

test('stopping one soldier leaves the others working', async () => {
  brain = async (p) => {
    if (who(p) === 'main') {
      return answered(p).length ? { content: 'finished' } : { calls: [
        ['send_infantry', { description: 'slow one', prompt: 'slow' }],
        ['send_infantry', { description: 'quick one', prompt: 'quick' }],
      ] };
    }
    if (firstUser(p) === 'slow') return { delay: 5000, content: 'never' };
    return { delay: 100, content: 'quick report' };
  };
  const s = session();
  const events = [];
  const turn = runTurn(s, 'two scouts', { emit: (e) => events.push(e) });
  await new Promise((r) => setTimeout(r, 60));
  const slow = listAgents(s).find((a) => a.description === 'slow one');
  assert.ok(stopAgent(s, slow.id));
  const stats = await turn;
  assert.equal(stats.interrupted, false);
  const results = s.messages.filter((m) => m.role === 'tool').map((m) => m.content);
  assert.match(results[0], /stopped this soldier/);
  assert.equal(results[1], 'quick report');
  assert.deepEqual(events.filter((e) => e.type === 'agent_end').map((e) => e.state).sort(), ['done', 'stopped']);
  assert.equal(s.messages.at(-1).content, 'finished');
});

test('plan mode allows only read-only scouts; custom agent types are listed and used', async () => {
  const s = session({}, 'plan');
  assert.match((await deploy(s, 'cavalry', { description: 'x', objective: 'y' })).result, /Plan mode/);
  assert.match((await deploy(s, 'infantry', { description: 'x', prompt: 'y', access: 'write', files: ['a.txt'] })).result, /Plan mode/);

  const dir = path.join(project, '.hierieschat', 'agents');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'reviewer.md'), '---\nname: reviewer\nrank: infantry\naccess: read\ndescription: Reviews a change for bugs.\ntools: read_file, search\n---\nYou are the reviewer. Look for bugs.\n');
  const s2 = session();
  assert.ok(s2.agentTypes.has('reviewer'));
  assert.match(forcesPrompt(s2.agentTypes, 'main'), /reviewer \(read\): Reviews a change for bugs\./);
  assert.ok(!forcesPrompt(s2.agentTypes, 'cavalry').includes('Cavalry types'));
  let sent;
  brain = (p) => { sent = p; return { content: 'looks fine' }; };
  const r = await deploy(s2, 'infantry', { description: 'review', prompt: 'Review it', type: 'reviewer' }, {});
  assert.equal(r.result, 'looks fine');
  assert.match(sent.messages[0].content, /^You are the reviewer/);
  assert.deepEqual(toolNames(sent).sort(), ['read_file', 'search']);
  fs.rmSync(path.join(project, '.hierieschat'), { recursive: true });
});

test('stream-json reports agents and tags what happens inside them', async () => {
  const { streamEvent } = await import('../src/print.js');
  const s = { id: 'sess' };
  assert.deepEqual(streamEvent(s, { type: 'agent_start', agent: { id: 'infantry-1', rank: 'infantry', parentId: null }, id: 'infantry-1', rank: 'infantry', agentType: 'infantry-scout', description: 'look', parentId: null, callId: 'c1', access: 'read', files: [], model: 'm' }),
    { type: 'agent_start', session_id: 'sess', agent_id: 'infantry-1', rank: 'infantry', agent_type: 'infantry-scout', description: 'look', parent_id: null, tool_use_id: 'c1', access: 'read', files: [], model: 'm' });
  const inside = streamEvent(s, { type: 'tool_result', agent: { id: 'infantry-1', rank: 'infantry', parentId: 'cavalry-1' }, id: 't', name: 'read_file', isError: false, content: 'x' });
  assert.deepEqual(inside.agent, { id: 'infantry-1', rank: 'infantry', parent_id: 'cavalry-1' });
  assert.equal(streamEvent(s, { type: 'tool_result', id: 't', name: 'read_file', isError: false, content: 'x' }).agent, undefined);
});
