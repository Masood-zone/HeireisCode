// File claims: an Infantry soldier sent with access "write" owns the files (or folders) it was
// given while it works. Nobody else (other soldiers, its Cavalry general, the main session) may
// change them until it finishes, and the soldier itself may change nothing else.
// Claims live on the root session (the user's conversation), shared by every agent under it.
import path from 'node:path';

const inside = (root, full) => {
  const r = path.relative(root, full);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

/** The root session's claims: Map of absolute path → { agentId, label }. */
export const claimsOf = (session) => ((session?.root ?? session).claims ??= new Map());

/** Who owns a path: the claim on it or on a folder above it, or null. */
export function ownerOf(session, full) {
  for (const [p, owner] of claimsOf(session)) if (inside(p, full)) return { path: p, ...owner };
  return null;
}

/**
 * Claim paths for an agent. Returns { ok: true, paths } or { ok: false, conflict } when one of them
 * (or a folder above or below it) already belongs to another running soldier.
 */
export function claim(session, cwd, agentId, label, files) {
  const claims = claimsOf(session);
  const paths = [...new Set((files ?? []).map((f) => path.resolve(cwd, String(f))))];
  for (const full of paths) {
    for (const [p, owner] of claims) {
      if (owner.agentId !== agentId && (inside(p, full) || inside(full, p))) {
        return { ok: false, conflict: { path: path.relative(cwd, full) || '.', owner } };
      }
    }
  }
  for (const full of paths) claims.set(full, { agentId, label });
  return { ok: true, paths };
}

/** Release everything an agent claimed. */
export function release(session, agentId) {
  const claims = claimsOf(session);
  for (const [p, owner] of claims) if (owner.agentId === agentId) claims.delete(p);
}

/**
 * Why a write to these absolute paths may not happen in this session, or null if it may.
 * session: the agent (or main) session doing the write.
 */
export function claimBlock(session, cwd, fullPaths) {
  if (!session) return null;
  const me = session.agentId ?? null;
  for (const full of fullPaths) {
    const shown = path.relative(cwd, full) || full;
    const owner = ownerOf(session, full);
    if (owner && owner.agentId !== me) {
      return `${shown} is assigned to Infantry "${owner.label}" while it works, so it can't be changed now. ` +
        (session.rank === 'infantry' ? 'Leave it alone and mention it in your report.' : 'Wait for that soldier to report back, or work on other files.');
    }
    if (session.rank === 'infantry' && session.access === 'write' && !(session.claimed ?? []).some((p) => inside(p, full))) {
      return `${shown} is not one of the files you were assigned (${(session.claimed ?? []).map((p) => path.relative(cwd, p) || '.').join(', ') || 'none'}), so you may not change it. ` +
        'If the task needs it, say so in your report.';
    }
  }
  return null;
}
