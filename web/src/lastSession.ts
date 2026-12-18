// Remembers which session a project folder had open, so a reload (or a tab that crashed on a long
// chat) lands back on the conversation instead of a fresh Home screen. Kept in this browser only.
const KEY = (cwd: string) => `hieries.session.${cwd || '.'}`;

export function lastSessionFor(cwd: string | null): string | null {
  try { return localStorage.getItem(KEY(cwd ?? '')); } catch { return null; }
}

export function rememberSession(cwd: string | null, id: string): void {
  try { localStorage.setItem(KEY(cwd ?? ''), id); } catch { /* private mode: no memory between reloads */ }
}

export function forgetSession(cwd: string | null): void {
  try { localStorage.removeItem(KEY(cwd ?? '')); } catch { /* ignore */ }
}
