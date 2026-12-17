// Checkpoints: what the agent's file tools changed, turn by turn, so /undo and /rewind can put
// the files back. Before write_file, append_file, edit_file or move_file touches a path, its
// previous content (or "did not exist") is recorded once per turn; after the write, a hash of the
// new content is kept so a later undo can tell whether someone changed the file since.
// Kept in memory for the running session. Changes made by run_command are not tracked.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** Files bigger than this are not recorded (undo reports them as skipped). */
export const MAX_TRACKED_BYTES = 5 * 1024 * 1024;
/** How many turns with changes are remembered. */
export const MAX_TURNS = 50;

const hash = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
const readBuf = (full) => { try { return fs.readFileSync(full); } catch { return null; } };
const isFile = (full) => { try { return fs.statSync(full).isFile(); } catch { return false; } };
const isDir = (full) => { try { return fs.statSync(full).isDirectory(); } catch { return false; } };

/** The checkpoint store of a session (created on first use). */
export function checkpoints(session) {
  return (session.checkpoints ??= { turns: [], current: null, seq: 0 });
}

/** Start recording a new turn. label: what the user asked (shown in /rewind).
 *  userAt: the position of the user message that started this turn among the conversation's
 *  user messages, so an edit of an earlier message knows which turns' files to put back. */
export function beginTurn(session, label = '') {
  const cp = checkpoints(session);
  const userAt = (session.messages ?? []).filter((m) => m.role === 'user').length - 1;
  cp.current = { id: ++cp.seq, label: String(label).replace(/\s+/g, ' ').trim().slice(0, 120), at: Date.now(), userAt, files: new Map(), moves: [], ops: [] };
  return cp.current;
}

/** Finish the current turn: keep it only if it changed something. */
export function endTurn(session) {
  const cp = checkpoints(session);
  const t = cp.current;
  cp.current = null;
  if (!t || (!t.files.size && !t.moves.length)) return null;
  cp.turns.push(t);
  if (cp.turns.length > MAX_TURNS) cp.turns.splice(0, cp.turns.length - MAX_TURNS);
  return t;
}

/** The turn being recorded, starting one if a tool runs outside a turn (SDK, tests). */
const turn = (session) => checkpoints(session).current ?? beginTurn(session, '(changes)');

/** Record a file's content before it is written. Only the first write in a turn counts. */
export function recordBefore(session, full) {
  if (!session) return;
  const t = turn(session);
  if (t.files.has(full)) return;
  let st = null;
  try { st = fs.statSync(full); } catch { /* does not exist yet */ }
  if (st && !st.isFile()) return;
  t.files.set(full, st && st.size > MAX_TRACKED_BYTES ? { tooBig: true } : { before: st ? readBuf(full) : null, after: null });
  t.ops.push({ type: 'file', full });
}

/** Record the content a file has after the agent wrote it (for conflict checks on undo). */
export function recordAfter(session, full) {
  if (!session) return;
  const e = turn(session).files.get(full);
  if (!e || e.tooBig) return;
  const buf = readBuf(full);
  e.after = buf ? hash(buf) : null;
}

/** Record a move (file or folder), undone by moving it back. */
export function recordMove(session, from, to) {
  if (!session) return;
  const t = turn(session);
  t.moves.push({ from, to });
  t.ops.push({ type: 'move', from, to });
}

/** Turns that can be undone, newest first: [{ id, label, at, files: [paths], moves }]. */
export function listTurns(session, cwd = session?.cwd ?? process.cwd()) {
  const rel = (f) => path.relative(cwd, f) || f;
  return [...checkpoints(session).turns].reverse().map((t) => ({
    id: t.id, label: t.label, at: t.at,
    files: [...t.files.keys()].map(rel),
    moves: t.moves.map((m) => `${rel(m.from)} → ${rel(m.to)}`),
  }));
}

/** Files that were changed again after the agent wrote them, in the turns from `id` on. */
export function conflictsFrom(session, id) {
  const out = [];
  const turns = checkpoints(session).turns.filter((x) => x.id >= id);
  // A file the agent moved away afterwards is checked through the move, not at its old path.
  const movedAway = new Set(turns.flatMap((t) => t.moves.map((m) => m.from)));
  for (const t of turns) {
    for (const [full, e] of t.files) {
      if (e.tooBig || movedAway.has(full)) continue;
      // The newest turn that wrote this file decides what "the agent's version" is.
      const later = checkpoints(session).turns.find((x) => x.id > t.id && x.files.has(full));
      if (later) continue;
      const now = readBuf(full);
      const nowHash = now ? hash(now) : null;
      if (nowHash !== e.after) out.push(full);
    }
  }
  return [...new Set(out)];
}

/**
 * Undo every turn from `id` (inclusive) to the newest, newest first. Files go back to how they
 * were before that turn; files the turn created are deleted; moves are reversed.
 * Unless force is set, nothing happens when a file was changed since the agent wrote it: the
 * result lists those in `conflicts`.
 * Returns { restored: [paths], deleted: [paths], moved: [..], skipped: [..], conflicts: [paths], turns }.
 */
export function undoFrom(session, id, { force = false } = {}) {
  const cp = checkpoints(session);
  const res = { restored: [], deleted: [], moved: [], skipped: [], conflicts: [], turns: 0 };
  const target = cp.turns.filter((t) => t.id >= id);
  if (!target.length) return res;
  if (!force) {
    res.conflicts = conflictsFrom(session, id);
    if (res.conflicts.length) return res;
  }
  for (const t of [...target].reverse()) {
    // Newest change first, so a file edited after a move is put back before the move is reversed.
    for (const op of [...t.ops].reverse()) {
      if (op.type === 'move') {
        const m = op;
        if ((isFile(m.to) || isDir(m.to)) && !fs.existsSync(m.from)) {
          fs.mkdirSync(path.dirname(m.from), { recursive: true });
          fs.renameSync(m.to, m.from);
          res.moved.push(`${m.to} → ${m.from}`);
        } else res.skipped.push(`${m.to} (could not move back to ${m.from})`);
        continue;
      }
      const full = op.full;
      const e = t.files.get(full);
      if (e.tooBig) { res.skipped.push(`${full} (too large to track)`); continue; }
      if (e.before === null) {
        if (isFile(full)) fs.rmSync(full, { force: true });
        res.restored = res.restored.filter((f) => f !== full);
        if (!res.deleted.includes(full)) res.deleted.push(full);
      } else {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, e.before);
        res.deleted = res.deleted.filter((f) => f !== full);
        if (!res.restored.includes(full)) res.restored.push(full);
      }
    }
    res.turns++;
  }
  cp.turns = cp.turns.filter((t) => t.id < id);
  return res;
}

/** Undo the newest turn that changed files. */
export function undoLast(session, opts) {
  const t = checkpoints(session).turns.at(-1);
  return t ? undoFrom(session, t.id, opts) : null;
}
