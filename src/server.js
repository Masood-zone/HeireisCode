// The HeireisCode web server: `h-chat web` serves the web app and drives the same agent the
// terminal uses. It runs on the user's own machine because the agent reads files and runs
// commands there, so it only listens on 127.0.0.1 and every API call needs a per-run token.
//
//   browser (web/dist) ──HTTP + Server-Sent Events──▶ this server ──▶ agent.js, session.js… (unchanged)
//
// Security, all of it on every request:
//   - bound to 127.0.0.1 only;
//   - Host must be 127.0.0.1:<port> or localhost:<port> (blocks DNS rebinding);
//   - Origin, when sent, must be this server (blocks cross-site requests);
//   - /api/* needs the token in the x-heireis-token header (the opened URL carries it once, in the
//     #fragment, which browsers never send to a server);
//   - request bodies must be JSON and are never logged; no response contains an API key, only
//     maskKey() output.
// startServer() never calls process.exit, so another process (the desktop shell) can host it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadSettings, saveUserSetting, addUserSettingItem } from './config.js';
import { createSession, startSession, resumeInto, expandSlash, prepareInput, setModel, setPermissionMode } from './session.js';
import { runTurn, abandonTurn } from './agent.js';
import { listSessions, loadSession, findSession, listProjects } from './sessions.js';
import { getProviders, pinnedContextWindow } from './providers.js';
import { verifyKey, modelsFor, effortFields } from './api.js';
import { supportsVision, IMAGES_DIR } from './attachments.js';
import { loadCredentials, saveKey, removeKeys, maskKey, loginTarget, EXTRA_LOGINS } from './auth.js';
import { fileSuggestions } from './suggest.js';
import { MODES } from './permissions.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DIST = path.join(here, '..', 'web', 'dist');
export const TOKEN_HEADER = 'x-heireis-token';
const MAX_BODY = 40 * 1024 * 1024; // a prompt may carry pasted images
const MAX_IMAGE = 20 * 1024 * 1024;
const MAX_DROPPED_FILE = 2 * 1024 * 1024;
const IMAGE_MIME = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' };
const REPLAY = 2000; // events kept per session so a reconnecting page can catch up
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const PAGE_CSP = "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
  "font-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const newToken = () => crypto.randomBytes(32).toString('base64url');

function sameToken(given, token) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given), b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Start the server. opts: { host = '127.0.0.1', port = 0 (any free port), cwd, token (random if
 * omitted), settings (default: the settings files for cwd), distDir (the built web app),
 * origins: [] extra allowed origins (the Vite dev server), log(message) }.
 * Resolves to { port, token, url, close() }; url opens the app with the token.
 */
export async function startServer(opts = {}) {
  const host = opts.host ?? '127.0.0.1';
  if (host !== '127.0.0.1') throw new Error('The HeireisCode server only listens on 127.0.0.1.');
  const cwd = path.resolve(opts.cwd ?? process.cwd());
  const token = opts.token ?? newToken();
  const distDir = opts.distDir ?? DEFAULT_DIST;
  const log = opts.log ?? (() => {});
  const settings = (dir = cwd) => opts.settings ?? loadSettings(dir);
  const extraOrigins = new Set(opts.origins ?? []);

  /** id → { session, seq, events[], clients:Set, pending:Map, controller, running, queue } */
  const open = new Map();
  let port = 0;

  const allowedHosts = () => new Set([...LOOPBACK].map((h) => `${h}:${port}`));
  const allowedOrigins = () => new Set([...[...LOOPBACK].map((h) => `http://${h}:${port}`), ...extraOrigins]);

  // ── Sessions ──────────────────────────────────────────────────────────────
  function emitTo(entry, event) {
    const e = { ...plain(event), seq: ++entry.seq, at: Date.now() };
    let data;
    try { data = JSON.stringify(e); } catch { data = JSON.stringify({ type: 'notice', level: 'warn', text: `Could not send a ${event?.type} event`, seq: e.seq }); }
    entry.events.push({ seq: e.seq, data });
    if (entry.events.length > REPLAY) entry.events.splice(0, entry.events.length - REPLAY);
    for (const res of entry.clients) res.write(`id: ${e.seq}\ndata: ${data}\n\n`);
  }

  function summary(entry) {
    const s = entry.session;
    const p = s.provider;
    const first = s.messages.find((m) => m.role === 'user');
    return {
      id: entry.id, cwd: s.cwd, cwdShort: shortPath(s.cwd), folder: path.basename(s.cwd), branch: gitBranch(s.cwd),
      title: first ? titleOf(first.content) : null,
      model: s.modelSpec, mode: s.permissions.mode, running: entry.running,
      effort: s.effort ?? null, thinking: !!s.thinking, autoThinking: s.autoThinking !== false,
      effortLevels: effortLevelsFor(s.provider, s.model),
      provider: p ? { id: p.id, name: p.name, available: !!p.available } : null,
      pending: [...entry.pending.values()].map((x) => x.request),
      todos: s.todos ?? [],
    };
  }

  /** A project folder from the page: it must exist and be a folder. Default: the folder h-chat web started in. */
  function folder(dir) {
    if (dir == null || dir === '') return cwd;
    const raw = String(dir).trim().replace(/^~(?=$|[\\/])/, os.homedir());
    const full = path.resolve(cwd, raw);
    let st;
    try { st = fs.statSync(full); } catch { throw new HttpError(400, `${raw} doesn't exist.`); }
    if (!st.isDirectory()) throw new HttpError(400, `${raw} isn't a folder.`);
    return full;
  }

  async function openSession({ resume, model, mode, dir } = {}) {
    let where = folder(dir);
    let saved = null;
    if (resume) {
      const found = findSession(String(resume), where);
      if (found.error) throw new HttpError(404, found.error);
      const already = open.get(found.id);
      if (already) return already;
      where = path.resolve(found.cwd);
      saved = loadSession(found.cwd, found.id);
    }
    const session = createSession({ cwd: where, settings: settings(where), model, permissions: { mode } });
    if (saved) resumeInto(session, saved);
    const entry = { id: session.id, session, seq: 0, events: [], clients: new Set(), pending: new Map(), controller: null, running: false, turn: null };
    open.set(entry.id, entry);
    if (saved) for (const e of replayEvents(saved.messages ?? [])) emitTo(entry, e);
    for (const w of await startSession(session)) emitTo(entry, { type: 'notice', level: 'warn', text: w });
    return entry;
  }

  const entryFor = (id) => {
    const e = open.get(String(id ?? ''));
    if (!e) throw new HttpError(404, 'No open session with that id.');
    return e;
  };

  /** Ask the page and wait for /answer. Stopping the turn answers "no". */
  function requester(entry, signal) {
    return (request) => new Promise((resolve) => {
      if (signal.aborted) { resolve({ choice: 'no' }); return; }
      const done = (answer) => {
        if (!entry.pending.has(request.id)) return;
        entry.pending.delete(request.id);
        signal.removeEventListener('abort', onAbort);
        emitTo(entry, { type: 'request_closed', id: request.id, choice: answer.choice });
        resolve(answer);
      };
      const onAbort = () => done({ choice: 'no' });
      signal.addEventListener('abort', onAbort, { once: true });
      entry.pending.set(request.id, { request, done });
      emitTo(entry, request);
    });
  }

  /** Pasted images are saved under ~/.heireischat/images (the agent reads them from disk); dropped files become <file> blocks. */
  function attachments(session, body) {
    const images = [];
    const blocks = [];
    const notes = [];
    for (const img of Array.isArray(body?.images) ? body.images.slice(0, 20) : []) {
      const ext = IMAGE_MIME[String(img?.mime)];
      if (!ext) throw new HttpError(400, `Images must be PNG, JPEG, GIF or WebP (${String(img?.name ?? 'image')}).`);
      const buf = Buffer.from(String(img?.data ?? ''), 'base64');
      if (!buf.length) throw new HttpError(400, 'An image was empty.');
      if (buf.length > MAX_IMAGE) throw new HttpError(413, `${String(img?.name ?? 'An image')} is over 20 MB.`);
      fs.mkdirSync(IMAGES_DIR, { recursive: true });
      const file = path.join(IMAGES_DIR, `web-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`);
      fs.writeFileSync(file, buf);
      images.push({ path: file, mime: String(img.mime) });
      notes.push(`Attached image ${String(img?.name ?? path.basename(file)).slice(0, 80)}`);
    }
    for (const f of Array.isArray(body?.files) ? body.files.slice(0, 20) : []) {
      const name = path.basename(String(f?.name ?? 'file')).slice(0, 120) || 'file';
      const text = String(f?.text ?? '');
      if (Buffer.byteLength(text) > MAX_DROPPED_FILE) throw new HttpError(413, `${name} is over 2 MB; attach it with @ from the project instead.`);
      blocks.push(`<file path="${name.replace(/"/g, "'")}" source="dropped by the user">\n${text}\n</file>`);
      notes.push(`Attached ${name}`);
    }
    if (images.length && !supportsVision(session.provider, session.model)) {
      notes.push(`${session.model} can't read images: it is only told that ${images.length === 1 ? 'an image was' : `${images.length} images were`} attached.`);
    }
    return { images, blocks, notes };
  }

  function startTurn(entry, text, body = {}) {
    const { session } = entry;
    if (!session.provider?.available) {
      throw new HttpError(400, `${session.provider?.name ?? 'The provider'} has no API key. Add one in Settings, or run "h-chat login".`);
    }
    const raw = String(text ?? '');
    const att = attachments(session, body);
    const expanded = expandSlash(session, raw);
    const prepared = prepareInput(session, expanded?.text ?? raw);
    const content = att.blocks.length ? `${prepared.content}\n\n${att.blocks.join('\n\n')}` : prepared.content;
    const notes = [...prepared.notes, ...att.notes];
    const controller = new AbortController();
    entry.controller = controller;
    entry.running = true;
    emitTo(entry, { type: 'turn_start', text: raw, notes, expanded: expanded?.kind ?? null });
    const io = { emit: (e) => { if (entry.controller === controller) emitTo(entry, e); }, request: requester(entry, controller.signal) };
    const turn = runTurn(session, att.images.length ? { text: content, images: att.images } : content, io, controller.signal);
    entry.turn = turn;
    turn.then(
      (stats) => { if (entry.controller === controller) emitTo(entry, { type: 'turn_end', stats: turnStats(stats) }); },
      (err) => { if (entry.controller === controller) emitTo(entry, { type: 'turn_error', message: String(err?.message ?? err).slice(0, 800) }); },
    ).finally(() => {
      if (entry.controller !== controller) return; // abandoned: a newer state owns the entry
      entry.controller = null;
      entry.running = false;
      entry.turn = null;
    });
  }

  function interrupt(entry, force) {
    if (!entry.running) return false;
    entry.controller?.abort();
    if (force) {
      // The stop wasn't honoured: leave that turn behind, as the terminal does on a second Esc.
      entry.controller = null;
      entry.running = false;
      entry.turn = null;
      abandonTurn(entry.session);
      emitTo(entry, { type: 'turn_end', stats: { interrupted: true, abandoned: true } });
    }
    return true;
  }

  /** Rebuild every open session's providers after a key changes, keeping its model. */
  function refreshProviders() {
    for (const entry of open.values()) {
      const s = entry.session;
      if (entry.running) continue;
      s.providers = getProviders(s.settings);
      try { setModel(s, s.modelSpec); } catch { /* keep what it had */ }
    }
  }

  // ── Providers and keys ────────────────────────────────────────────────────
  function providerList() {
    const saved = loadCredentials();
    const rows = [...Object.values(getProviders(settings())), ...Object.values(EXTRA_LOGINS)];
    return rows.map((p) => {
      const key = p.keyEnv ? process.env[p.keyEnv] : null;
      return {
        id: p.id, name: p.name, local: !!p.local, needsKey: !!p.keyEnv && !p.local, site: p.site ?? null,
        hasKey: !!key, maskedKey: key ? maskKey(key) : null, saved: !!(p.keyEnv && saved[p.keyEnv]),
        fromEnvironment: !!(key && p.keyEnv && saved[p.keyEnv] !== key),
        search: !!EXTRA_LOGINS[p.id],
      };
    });
  }

  async function putKey(id, key) {
    const target = loginTarget(id, getProviders(settings()));
    if (!target || target.id !== String(id).toLowerCase()) throw new HttpError(404, `Can't add a key for "${id}".`);
    key = String(key ?? '').trim();
    if (!key) throw new HttpError(400, 'An API key is required.');
    if (key.length > 4096 || /\s/.test(key)) throw new HttpError(400, "That doesn't look like an API key.");
    if (!EXTRA_LOGINS[target.id]) {
      try { await verifyKey(target, key); } catch (e) {
        const status = e?.response?.status;
        if (status === 401 || status === 403) throw new HttpError(400, `${target.name} refused that key (${status}). Check it and try again.`);
        throw new HttpError(502, `Could not check the key with ${target.name}: ${String(e?.message ?? e).replaceAll(key, maskKey(key))}`);
      }
    }
    saveKey(target.keyEnv, key);
    process.env[target.keyEnv] = key;
    refreshProviders();
    return { id: target.id, name: target.name, hasKey: true, maskedKey: maskKey(key), saved: true };
  }

  function deleteKey(id) {
    const target = loginTarget(id, getProviders(settings()));
    if (!target) throw new HttpError(404, `Unknown provider "${id}".`);
    const saved = loadCredentials()[target.keyEnv];
    const removed = removeKeys(target.keyEnv);
    if (saved && process.env[target.keyEnv] === saved) delete process.env[target.keyEnv];
    refreshProviders();
    const left = process.env[target.keyEnv];
    return { id: target.id, removed: removed.length > 0, hasKey: !!left, maskedKey: left ? maskKey(left) : null };
  }

  // ── Routes ────────────────────────────────────────────────────────────────
  async function api(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
    const m = req.method;
    const body = m === 'POST' || m === 'PUT' ? await readJson(req) : null;

    if (m === 'GET' && parts[0] === 'health') return send(res, 200, { ok: true, cwd });

    if (m === 'GET' && parts[0] === 'events' && parts.length === 1) {
      return events(req, res, entryFor(url.searchParams.get('session')));
    }

    if (parts[0] === 'sessions') {
      if (parts.length === 1 && m === 'GET') {
        const dir = folder(url.searchParams.get('cwd'));
        return send(res, 200, {
          cwd: dir,
          open: [...open.values()].filter((e) => e.session.cwd === dir).map(summary),
          saved: listSessions(dir).map(({ file, ...s }) => s),
        });
      }
      if (parts.length === 1 && m === 'POST') {
        const mode = body?.mode == null ? undefined : String(body.mode);
        if (mode && !MODES.includes(mode)) throw new HttpError(400, `Unknown mode "${mode}".`);
        let entry;
        try { entry = await openSession({ resume: body?.resume, model: body?.model ? String(body.model) : undefined, mode, dir: body?.cwd }); }
        catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, e.message); }
        return send(res, 201, summary(entry));
      }
      const entry = entryFor(parts[1]);
      const action = parts[2];
      if (!action && m === 'GET') return send(res, 200, summary(entry));
      if (action === 'prompt' && m === 'POST') {
        if (entry.running) throw new HttpError(409, 'A reply is still running. Stop it first, or wait for it to finish.');
        const text = String(body?.text ?? '');
        if (!text.trim()) throw new HttpError(400, 'The message is empty.');
        startTurn(entry, text, body);
        return send(res, 202, { ok: true });
      }
      if (action === 'answer' && m === 'POST') {
        const p = entry.pending.get(String(body?.id ?? ''));
        if (!p) throw new HttpError(404, 'That question was already answered or has expired.');
        const choice = String(body?.choice ?? '');
        if (!p.request.options.some((o) => o.id === choice)) throw new HttpError(400, `Unknown choice "${choice}".`);
        p.done({ choice, feedback: String(body?.feedback ?? '').slice(0, 4000) });
        return send(res, 200, { ok: true });
      }
      if (action === 'interrupt' && m === 'POST') return send(res, 200, { ok: true, stopped: interrupt(entry, !!body?.force) });
      if (action === 'mode' && m === 'POST') {
        try { const mode = setPermissionMode(entry.session, String(body?.mode ?? '')); emitTo(entry, { type: 'mode', mode }); }
        catch (e) { throw new HttpError(400, e.message); }
        return send(res, 200, summary(entry));
      }
      if (action === 'settings' && m === 'POST') {
        const s = entry.session;
        if ('thinking' in (body ?? {})) s.thinking = !!body.thinking;
        if ('effort' in (body ?? {})) {
          const want = body.effort == null || body.effort === '' ? undefined : String(body.effort);
          if (want && !effortLevelsFor(s.provider, s.model).includes(want)) throw new HttpError(400, `${s.model} has no "${want}" effort.`);
          s.effort = want;
        }
        return send(res, 200, summary(entry));
      }
      if (action === 'model' && m === 'POST') {
        if (entry.running) throw new HttpError(409, 'Wait for the reply to finish before switching models.');
        try { setModel(entry.session, String(body?.model ?? '')); } catch (e) { throw new HttpError(400, e.message); }
        rememberModel(entry.session);
        emitTo(entry, { type: 'model', model: entry.session.modelSpec });
        return send(res, 200, summary(entry));
      }
      if (action === 'close' && m === 'POST') {
        interrupt(entry, true);
        for (const c of entry.clients) c.end();
        open.delete(entry.id);
        return send(res, 200, { ok: true });
      }
      throw new HttpError(404, 'Not found.');
    }

    if (m === 'GET' && parts[0] === 'files') {
      const id = url.searchParams.get('session');
      const dir = id ? entryFor(id).session.cwd : cwd;
      return send(res, 200, { files: fileSuggestions(dir, String(url.searchParams.get('q') ?? '')).slice(0, 50).map((f) => ({ ...f, lines: f.dir ? null : lineCount(path.join(dir, f.name)) })) });
    }

    if (m === 'GET' && parts[0] === 'projects') {
      const here = { cwd, name: path.basename(cwd), updated: null, sessions: listSessions(cwd).length };
      const rest = listProjects().filter((p) => path.resolve(p.cwd) !== cwd && fs.existsSync(p.cwd));
      const recent = listProjects().find((p) => path.resolve(p.cwd) === cwd);
      return send(res, 200, { projects: [{ ...here, updated: recent?.updated ?? null }, ...rest].slice(0, 12).map((p) => ({ ...p, cwdShort: shortPath(p.cwd) })) });
    }

    if (m === 'GET' && parts[0] === 'models') {
      const id = url.searchParams.get('session');
      const s = id ? entryFor(id).session : null;
      const providers = s?.providers ?? getProviders(settings());
      const groups = Object.values(providers).filter((p) => p.available).map((p) => ({
        id: p.id, name: p.name, local: !!p.local,
        models: [...new Set([...(p.models ?? []), ...(p.defaultModel ? [p.defaultModel] : [])])].map((mid) => modelRow(p, mid)),
      })).filter((g) => g.models.length || g.local);
      return send(res, 200, { current: s?.modelSpec ?? null, groups });
    }

    if (m === 'GET' && parts[0] === 'commands') {
      const id = url.searchParams.get('session');
      const s = id ? entryFor(id).session : createSession({ cwd, settings: settings() });
      const row = (kind) => (x) => ({ name: x.name, description: x.description ?? '', kind, scope: x.scope ?? null });
      return send(res, 200, {
        commands: [
          { name: 'init', description: 'Write a HEIREIS.md for this project', kind: 'builtin', scope: null },
          ...[...s.commands.values()].map(row('command')),
          ...[...s.skills.values()].map(row('skill')),
        ],
      });
    }

    if (parts[0] === 'providers') {
      if (parts.length === 1 && m === 'GET') return send(res, 200, { providers: providerList() });
      if (parts.length === 3 && parts[2] === 'models' && m === 'GET') {
        const p = getProviders(settings())[parts[1]];
        if (!p?.available) throw new HttpError(404, `${parts[1]} isn't set up.`);
        let list;
        try { list = await modelsFor(p, { all: true }); } catch (e) { throw new HttpError(502, `Could not list ${p.name}'s models: ${String(e?.message ?? e).slice(0, 200)}`); }
        return send(res, 200, { models: list.slice(0, 2000).map((x) => modelRow(p, x.id, x)) });
      }
      if (parts.length === 3 && parts[2] === 'key' && m === 'PUT') return send(res, 200, await putKey(parts[1], body?.key));
      if (parts.length === 3 && parts[2] === 'key' && m === 'DELETE') return send(res, 200, deleteKey(parts[1]));
    }

    throw new HttpError(404, 'Not found.');
  }

  function events(req, res, entry) {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const last = Number(req.headers['last-event-id'] ?? new URL(req.url, 'http://x').searchParams.get('after') ?? 0) || 0;
    res.write(': connected\n\n');
    for (const e of entry.events) if (e.seq > last) res.write(`id: ${e.seq}\ndata: ${e.data}\n\n`);
    entry.clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
    req.on('close', () => { clearInterval(ping); entry.clients.delete(res); });
  }

  function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, { error: 'Bad path.' }); }
    const root = path.resolve(distDir);
    let file = path.resolve(root, '.' + path.posix.normalize('/' + rel));
    if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, { error: 'Forbidden.' });
    let st = null;
    try { st = fs.statSync(file); } catch { /* fall through to index.html */ }
    if (!st || st.isDirectory()) {
      // Unknown paths that look like files are 404s; everything else is the app (index.html).
      if (!st && path.extname(file)) return send(res, 404, { error: 'Not found.' });
      file = path.join(root, 'index.html');
      try { st = fs.statSync(file); } catch { return missingBuild(res); }
    }
    const isHtml = file.endsWith('.html');
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': isHtml ? 'no-store' : 'public, max-age=31536000, immutable',
      ...(isHtml ? { 'Content-Security-Policy': PAGE_CSP } : {}),
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  }

  function missingBuild(res) {
    const html = '<!doctype html><meta charset="utf-8"><title>HeireisCode</title>' +
      '<body style="font:15px system-ui;margin:3rem;color:#1b2a4a"><h1>HeireisCode</h1>' +
      '<p>The web app has not been built yet. Run <code>pnpm --dir web install</code> and ' +
      '<code>pnpm --dir web build</code>, then reload this page.</p></body>';
    res.writeHead(503, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP, 'Cache-Control': 'no-store' });
    res.end(html);
  }

  // ── The server ────────────────────────────────────────────────────────────
  const server = http.createServer(async (req, res) => {
    let url;
    try {
      // Host check first: a page on another site that re-points its DNS name at 127.0.0.1 sends its own Host.
      if (!allowedHosts().has(String(req.headers.host ?? '').toLowerCase())) throw new HttpError(403, 'Unexpected Host header.');
      const origin = req.headers.origin;
      if (origin !== undefined && !allowedOrigins().has(String(origin).toLowerCase())) throw new HttpError(403, 'Cross-origin requests are not allowed.');
      url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        if (!sameToken(req.headers[TOKEN_HEADER], token)) throw new HttpError(401, 'Missing or wrong token. Open HeireisCode from the link h-chat web printed.');
        await api(req, res, url);
      } else {
        serveStatic(req, res, url);
      }
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) log(`error: ${req.method} ${url?.pathname ?? ''}: ${e?.message ?? e}`);
      if (!res.headersSent) send(res, status, { error: e?.message ?? 'Server error.' });
      else res.end();
    }
  });
  server.headersTimeout = 30_000;
  server.requestTimeout = 0; // the event stream stays open

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 0, host, () => { server.off('error', reject); resolve(); });
  });
  port = server.address().port;

  const close = () => new Promise((resolve) => {
    for (const entry of open.values()) {
      entry.controller?.abort();
      for (const c of entry.clients) c.end();
    }
    open.clear();
    server.close(() => resolve());
    server.closeAllConnections?.();
  });

  return { port, token, url: `http://127.0.0.1:${port}/#token=${token}`, close, server };
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

/** The JSON body (at most 1 MB). Requires Content-Type: application/json, which a plain HTML form can't send. */
async function readJson(req) {
  const type = String(req.headers['content-type'] ?? '');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request body too large.');
    chunks.push(chunk);
  }
  if (!size) return {};
  if (!/^application\/json\b/i.test(type)) throw new HttpError(415, 'Send JSON.');
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { throw new HttpError(400, 'The body is not valid JSON.'); }
}

const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
/** The event with terminal colour codes taken out of its text (summaries are coloured for the CLI). */
function plain(event) {
  const out = { ...event };
  for (const k of ['summary', 'text']) if (typeof out[k] === 'string' && out[k].includes('\x1b')) out[k] = out[k].replace(ANSI, '');
  return out;
}

/** The path with the home folder shown as ~. */
function shortPath(p) {
  const home = os.homedir();
  return home && (p === home || p.startsWith(home + path.sep)) ? '~' + p.slice(home.length) : p;
}

/** The current git branch, read from .git/HEAD (no git process); null outside a repository. */
export function gitBranch(cwd) {
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    const dotGit = path.join(dir, '.git');
    try {
      let gitDir = dotGit;
      if (fs.statSync(dotGit).isFile()) {
        const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'));
        if (!m) return null;
        gitDir = path.resolve(dir, m[1].trim());
      }
      const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
      const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
      return ref ? ref[1] : head.slice(0, 7);
    } catch { /* not here */ }
    if (path.dirname(dir) === dir) return null;
  }
}

/** A session title: the first thing the user asked, on one line (as sessions.js saves it). */
function titleOf(content) {
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => p?.text ?? '').join(' ') : String(content?.text ?? '');
  return text.replace(/<(file|folder)\b[\s\S]*?<\/\1>/g, '').replace(/<system-note>[\s\S]*?<\/system-note>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || null;
}

/** Effort levels the model takes: the provider's list (Anthropic), else low/medium/high when it has an effort setting. */
function effortLevelsFor(provider, model) {
  if (!provider) return [];
  if (provider.effortLevels) return provider.effortLevels;
  return effortFields(provider, model, 'medium') === null ? [] : ['low', 'medium', 'high'];
}

/** One model for the picker: { spec, id, provider, context, vision, tools }. */
function modelRow(p, id, listed = {}) {
  const mo = p.modelOptions?.[id] ?? {};
  return {
    spec: `${p.id}:${id}`, id, provider: p.id,
    context: pinnedContextWindow(p, id) ?? (Number(listed.context_length ?? listed.context_window) || null),
    vision: supportsVision(p, id),
    tools: mo.tools !== false && listed.supports_tools !== false,
  };
}

/** Save the chosen model as the default and add it to the list, as /model does in the CLI. */
function rememberModel(session) {
  try {
    saveUserSetting('model', session.modelSpec);
    if (!(session.provider.models ?? []).includes(session.model)) {
      session.provider.models = [...(session.provider.models ?? []), session.model];
      addUserSettingItem('models', session.modelSpec);
    }
  } catch { /* the choice still applies to this session */ }
}

/** Lines in a text file for the @ list, or null when it is large or unreadable. */
function lineCount(full) {
  try {
    const st = fs.statSync(full);
    if (!st.isFile() || st.size > 512 * 1024) return null;
    const buf = fs.readFileSync(full);
    if (buf.subarray(0, 8000).includes(0)) return null;
    let n = 1;
    for (const b of buf) if (b === 10) n++;
    return buf.length && buf[buf.length - 1] === 10 ? n - 1 : n;
  } catch { return null; }
}

/**
 * Events that redraw a saved conversation when it is resumed: each user message starts a turn,
 * assistant text and tool calls follow, and each turn ends with an (empty) footer.
 */
export function replayEvents(messages) {
  const out = [];
  const names = new Map();
  const inputs = new Map();
  let open = false;
  const end = () => { if (open) out.push({ type: 'turn_end', stats: { replayed: true } }); open = false; };
  for (const m of messages) {
    if (m.role === 'user') {
      const raw = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.filter((x) => x?.type === 'text').map((x) => x.text).join('\n') : String(m.content?.text ?? '');
      if (/^<verify>/.test(raw.trim())) continue; // the post-edit check talking to the model
      const notes = [...raw.matchAll(/<file path="([^"]+)"/g)].map((x) => `Attached ${x[1]}`);
      const text = raw.replace(/<system-note>[\s\S]*?<\/system-note>/g, '').replace(/\n*<(file|folder)\b[\s\S]*?<\/\1>/g, '').trim();
      if (!text && !notes.length) continue;
      end();
      out.push({ type: 'turn_start', text, notes, expanded: null, replayed: true });
      open = true;
      continue;
    }
    if (!open) { out.push({ type: 'turn_start', text: '', notes: [], expanded: null, replayed: true }); open = true; }
    if (m.role === 'assistant') {
      const text = typeof m.content === 'string' ? m.content : '';
      if (text.trim()) { out.push({ type: 'text_delta', text }); out.push({ type: 'reply_end' }); }
      for (const tc of m.tool_calls ?? []) {
        let input = {};
        try { input = JSON.parse(tc.function?.arguments || '{}'); } catch { /* keep {} */ }
        names.set(tc.id, tc.function?.name);
        inputs.set(tc.id, input);
        out.push({ type: 'tool_use', id: tc.id, name: tc.function?.name, input });
      }
    } else if (m.role === 'tool') {
      const content = String(m.content ?? '');
      const name = names.get(m.tool_call_id) ?? 'tool';
      const first = content.split('\n').find((l) => l.trim()) ?? '';
      out.push({
        type: 'tool_result', id: m.tool_call_id, name, content, isError: /^(Error|The user denied|Permission to use)/.test(content),
        summary: first.length > 100 ? first.slice(0, 99) + '…' : first,
        ...(name === 'todo_write' && Array.isArray(inputs.get(m.tool_call_id)?.todos) ? { display: { kind: 'todos', todos: inputs.get(m.tool_call_id).todos } } : {}),
      });
    }
  }
  end();
  return out;
}

/** Plain numbers from runTurn's stats. */
function turnStats(s) {
  if (!s || typeof s !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(s)) if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[k] = v;
  return out;
}
