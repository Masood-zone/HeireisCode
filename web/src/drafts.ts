// Per-session composer drafts (screen 27): a half-written prompt is kept in this browser only,
// so it survives a reload or a switch to another session. The sidebar shows which sessions have
// one (a gold dot and a preview line). Saving or clearing announces it with a "hieries-drafts"
// event so the sidebar can update without a server round-trip.
export const DRAFTS_EVENT = 'hieries-drafts';
const PREFIX = 'hieries.draft.';

export interface Draft { text: string; at: number }

const announce = () => { try { window.dispatchEvent(new Event(DRAFTS_EVENT)); } catch { /* no window */ } };

/** Keep the session's draft. Empty text removes it. */
export function saveDraft(sessionId: string, text: string) {
  if (!sessionId) return;
  try {
    if (!text.trim()) localStorage.removeItem(PREFIX + sessionId);
    else localStorage.setItem(PREFIX + sessionId, JSON.stringify({ text, at: Date.now() } satisfies Draft));
    announce();
  } catch { /* private mode or no storage */ }
}

/** The session's saved draft, if it has one with text. */
export function loadDraft(sessionId: string): Draft | null {
  try {
    const raw = localStorage.getItem(PREFIX + sessionId);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return d && typeof d.text === 'string' && d.text.trim() ? d : null;
  } catch { return null; }
}

export function clearDraft(sessionId: string) {
  if (!sessionId) return;
  try { localStorage.removeItem(PREFIX + sessionId); announce(); } catch { /* ignore */ }
}

/** Every session with a saved draft, by session id (the sidebar's gold dots). */
export function draftSessions(): Record<string, Draft> {
  const out: Record<string, Draft> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      try {
        const d = JSON.parse(localStorage.getItem(k) ?? '') as Draft;
        if (d?.text?.trim()) out[k.slice(PREFIX.length)] = d;
      } catch { /* skip a broken entry */ }
    }
  } catch { /* storage unavailable */ }
  return out;
}
