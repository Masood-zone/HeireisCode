// `h-chat web` reuses a running server: the run file, the health check, stale files.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hchat-webrun-'));
process.env.HIERIES_CONFIG_DIR = path.join(tmp, 'home');
const project = path.join(tmp, 'project');
fs.mkdirSync(project);
const { startServer } = await import('../src/server.js');
const { recordRunning, findRunning, forgetRunning, linkFor } = await import('../src/webrun.js');
const file = path.join(tmp, 'home', 'web.json');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('a running server is found with its token; a stopped one leaves no stale file', async () => {
  const srv = await startServer({ cwd: project, port: 0, settings: {} });
  recordRunning(srv, file);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(await findRunning(file), { port: srv.port, token: srv.token });
  assert.equal(linkFor(srv, '/a b'), `http://127.0.0.1:${srv.port}/#token=${encodeURIComponent(srv.token)}&cwd=%2Fa%20b`);
  forgetRunning('someone-else', file); // another run's token: the file stays
  assert.ok(fs.existsSync(file));
  await srv.close();
  assert.equal(await findRunning(file, 500), null);
  assert.ok(!fs.existsSync(file));
});

test('a wrong token or a broken file counts as not running', async () => {
  const srv = await startServer({ cwd: project, port: 0, settings: {} });
  fs.writeFileSync(file, JSON.stringify({ pid: 1, port: srv.port, token: 'wrong' }));
  assert.equal(await findRunning(file), null);
  fs.writeFileSync(file, 'not json');
  assert.equal(await findRunning(file), null);
  recordRunning(srv, file);
  forgetRunning(srv.token, file);
  assert.ok(!fs.existsSync(file));
  await srv.close();
});
