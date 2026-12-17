// Remembers the running `h-chat web` server, so a second `h-chat web` opens the one that is
// already running (on the folder it was started in) instead of starting another server.
//   ~/.hierieschat/web.json  { pid, port, token }   readable only by you, like config.json
import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './config.js';
import { TOKEN_HEADER } from './server.js';

export const RUN_FILE = path.join(HOME, 'web.json');

/** Write down the server that just started. */
export function recordRunning({ port, token }, file = RUN_FILE) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, port, token }) + '\n', { mode: 0o600 });
    try { fs.chmodSync(file, 0o600); } catch { /* not supported on this file system */ }
  } catch { /* reuse is a convenience: without the file a second run just starts its own server */ }
}

/** Forget the server, but only if the file still describes this one (another run may have replaced it). */
export function forgetRunning(token, file = RUN_FILE) {
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (d.token === token) fs.rmSync(file, { force: true });
  } catch { /* nothing to forget */ }
}

/**
 * The server a previous `h-chat web` left running, if it still answers with its token:
 * { port, token }. A stale file (the server was killed) is removed and null returned.
 */
export async function findRunning(file = RUN_FILE, timeoutMs = 2000) {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  const port = Number(d?.port);
  if (!Number.isInteger(port) || port <= 0 || typeof d?.token !== 'string') { fs.rmSync(file, { force: true }); return null; }
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { [TOKEN_HEADER]: d.token }, signal: AbortSignal.timeout(timeoutMs) });
    if (r.ok && (await r.json())?.ok) return { port, token: d.token };
  } catch { /* not running */ }
  fs.rmSync(file, { force: true });
  return null;
}

/** The link that opens the running server on a folder. */
export const linkFor = ({ port, token }, cwd) =>
  `http://127.0.0.1:${port}/#token=${encodeURIComponent(token)}${cwd ? `&cwd=${encodeURIComponent(cwd)}` : ''}`;
