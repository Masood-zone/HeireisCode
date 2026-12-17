// Saving and resuming conversations. One JSON file per session, grouped by project folder:
//   ~/.hierieschat/sessions/<project-folder-key>/<session-id>.json
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { HOME } from './config.js';

const ROOT = path.join(HOME, 'sessions');
const KEEP_PER_PROJECT = 30;

const projectKey = (cwd) => path.resolve(cwd).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(-120);
const dirFor = (cwd) => path.join(ROOT, projectKey(cwd));

export function newSessionId() {
  const d = new Date();
  const stamp = d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15); // 20261215-143005
  return `${stamp}-${randomUUID().slice(0, 6)}`;
}

/** A short title: the first thing the user asked. */
function titleOf(messages) {
  const first = messages.find((m) => m.role === 'user');
  if (!first) return '(empty)';
  const c = first.content;
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join(' ') : String(c?.text ?? c ?? '');
  // Leave out the mode note and attached file blocks the message carries for the model.
  return text.replace(/<system-note>[\s\S]*?<\/system-note>/g, '').replace(/<(file|folder|attachment|document)\b[\s\S]*?<\/\1>/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 80) || '(empty)';
}

/** Write the session to disk. Safe to call often; writes via a temp file so a crash can't corrupt it. */
export function saveSession(session) {
  if (!session.messages.some((m) => m.role === 'user')) return; // nothing worth saving yet
  const dir = dirFor(session.cwd);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${session.id}.json`);
  const data = {
    id: session.id,
    cwd: session.cwd,
    model: session.modelSpec ?? session.model,
    thinking: session.thinking,
    todos: session.todos ?? [],
    created: session.created,
    updated: new Date().toISOString(),
    title: session.customTitle || titleOf(session.messages),
    ...(session.customTitle ? { customTitle: session.customTitle } : {}),
    contextTokens: session.contextTokens ?? 0,
    messages: session.messages.slice(1), // the system prompt is rebuilt fresh on resume
  };
  // Cavalry and Infantry sent in this conversation, with their own messages (shown again on resume).
  const agents = [...(session.forces?.agents?.values() ?? [])];
  if (agents.length) {
    data.agents = agents.map(({ controller, session: _s, stoppedByUser, changedFiles, ...a }) => ({ ...a, changedFiles: [...(changedFiles ?? [])] }));
  }
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

/** Sessions for this folder, newest first: [{ id, title, updated, messageCount, file }]. */
export function listSessions(cwd) {
  const dir = dirFor(cwd);
  let names;
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      out.push({ id: d.id, title: d.title, updated: d.updated, model: d.model, messageCount: d.messages.length, file: path.join(dir, n) });
    } catch { /* skip unreadable file */ }
  }
  out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  // Keep the folder tidy.
  for (const old of out.slice(KEEP_PER_PROJECT)) { try { fs.unlinkSync(old.file); } catch { /* ignore */ } }
  return out.slice(0, KEEP_PER_PROJECT);
}

/**
 * Find a session by ID, or by any unique part of it (e.g. its last 6 characters).
 * Looks in this folder first, then in every folder.
 * Returns { id, cwd } or { error }.
 */
export function findSession(query, cwd) {
  const q = String(query).trim().toLowerCase();
  if (!q) return { error: 'No session ID given.' };
  const search = (dirs) => {
    const hits = [];
    for (const dir of dirs) {
      let names;
      try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { continue; }
      for (const n of names) {
        const id = n.slice(0, -5);
        if (id.toLowerCase() === q) return [{ id, dir }];
        if (id.toLowerCase().includes(q)) hits.push({ id, dir });
      }
    }
    return hits;
  };
  let hits = search([dirFor(cwd)]);
  if (!hits.length) {
    let all = [];
    try { all = fs.readdirSync(ROOT).map((d) => path.join(ROOT, d)); } catch { /* no sessions at all */ }
    hits = search(all);
  }
  if (!hits.length) return { error: `No saved session matches "${query}". Run "h-chat sessions" to see them.` };
  if (hits.length > 1) return { error: `"${query}" matches ${hits.length} sessions (${hits.slice(0, 4).map((h) => h.id).join(', ')}…). Use more of the ID.` };
  const d = JSON.parse(fs.readFileSync(path.join(hits[0].dir, `${hits[0].id}.json`), 'utf8'));
  return { id: d.id, cwd: d.cwd };
}

const SAFE_ID = /^[\w-]+$/;
const fileFor = (cwd, id) => {
  if (!SAFE_ID.test(String(id ?? ''))) throw new Error('Bad session ID.');
  return path.join(dirFor(cwd), `${id}.json`);
};

/** Give a saved session its own title (shown by `h-chat sessions` and the web sidebar). */
export function renameSession(cwd, id, title) {
  const file = fileFor(cwd, id);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.customTitle = title;
  d.title = title;
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d));
  fs.renameSync(tmp, file);
}

/** Delete a saved session. Returns false when there was no such file. */
export function deleteSession(cwd, id) {
  try { fs.unlinkSync(fileFor(cwd, id)); return true; }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}

export function loadSession(cwd, id) {
  const d = JSON.parse(fs.readFileSync(path.join(dirFor(cwd), `${id}.json`), 'utf8'));
  return d;
}

/**
 * Project folders that have saved sessions, newest first: [{ cwd, name, updated, sessions }].
 * Reads only the newest file of each folder.
 */
export function listProjects() {
  let dirs;
  try { dirs = fs.readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(ROOT, d.name)); } catch { return []; }
  const out = [];
  for (const dir of dirs) {
    let files;
    try {
      files = fs.readdirSync(dir).filter((n) => n.endsWith('.json'))
        .map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t);
    } catch { continue; }
    if (!files.length) continue;
    try {
      const d = JSON.parse(fs.readFileSync(path.join(dir, files[0].n), 'utf8'));
      if (d.cwd) out.push({ cwd: d.cwd, name: path.basename(d.cwd), updated: d.updated ?? new Date(files[0].t).toISOString(), sessions: files.length });
    } catch { /* skip unreadable file */ }
  }
  return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
}

/** "5 min ago", "yesterday", … */
export function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  return `${Math.floor(s / 86400)} days ago`;
}
