// The sidebar (01, 02, 12): New session, the project picker, the project's sessions under
// Today / Yesterday / Earlier. No account avatar.
import { useEffect, useRef, useState } from 'react';
import { Archive, Check, ChevronsUpDown, FolderOpen, FolderPlus, History, MessageSquare, Plus, Settings as SettingsIcon } from 'lucide-react';
import { api, type Project, type SavedSession } from '../api';
import { LogoMark, Wordmark } from './Logo';

/** "now", "5m", "2h", "1d", "4d", "3w". */
export function shortAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return '';
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 86_400 * 14) return `${Math.floor(s / 86_400)}d`;
  return `${Math.floor(s / (86_400 * 7))}w`;
}

/** Sessions split by local calendar day: Today, Yesterday, Earlier. */
export function groupByDay<T extends { updated: string }>(list: T[], now = new Date()): { label: 'Today' | 'Yesterday' | 'Earlier'; items: T[] }[] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = { Today: [] as T[], Yesterday: [] as T[], Earlier: [] as T[] };
  for (const s of list) {
    const t = new Date(s.updated).getTime();
    (t >= start ? groups.Today : t >= start - 86_400_000 ? groups.Yesterday : groups.Earlier).push(s);
  }
  return (['Today', 'Yesterday', 'Earlier'] as const).filter((k) => groups[k].length).map((label) => ({ label, items: groups[label] }));
}

const GROUP_ICON = { Today: MessageSquare, Yesterday: History, Earlier: Archive };

export function Sidebar({ cwd, folderName, currentId, refreshKey, settingsOpen, overlay = false, onNew, onOpen, onProject, onSettings, onClose }: {
  cwd: string | null; folderName: string | null; currentId: string | null; refreshKey: number; settingsOpen: boolean;
  /** Shown over the page from the narrow window's rail (11). */
  overlay?: boolean;
  onNew: () => void; onOpen: (id: string) => void; onProject: (cwd: string) => void; onSettings: () => void; onClose?: () => void;
}) {
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  useEffect(() => {
    if (!cwd) return;
    let live = true;
    api.listSessions(cwd).then((r) => { if (live) setSessions(r.saved); }).catch(() => {});
    return () => { live = false; };
  }, [cwd, refreshKey]);

  return (
    <aside className={`flex w-[264px] shrink-0 flex-col border-r border-border bg-sidebar px-4 py-5 ${overlay ? 'absolute inset-y-0 left-0 z-50 shadow-composer' : ''}`} aria-label="Sessions"
      onKeyDown={(e) => { if (overlay && e.key === 'Escape') { e.preventDefault(); onClose?.(); } }}>
      <div className="px-2"><Wordmark size={32} /></div>
      <button type="button" onClick={onNew}
        className="mt-6 flex items-center justify-center gap-2 rounded-card bg-primary px-4 py-2.5 text-[15px] font-medium text-on-primary hover:opacity-95">
        <Plus size={16} />New session
      </button>
      <ProjectPicker cwd={cwd} name={folderName} onProject={onProject} />
      <nav className="mt-4 min-h-0 flex-1 overflow-y-auto">
        {groupByDay(sessions).map((g) => {
          const Icon = GROUP_ICON[g.label];
          return (
            <section key={g.label} className="mb-3">
              <h2 className="flex items-center gap-2 px-2 pb-1 text-[12px] font-medium text-muted"><Icon size={13} />{g.label}</h2>
              <ul>
                {g.items.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => onOpen(s.id)} aria-current={s.id === currentId ? 'page' : undefined}
                      className={`flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-[14px] ${s.id === currentId ? 'bg-gold-tint font-medium text-text' : 'text-muted hover:bg-surface hover:text-text'}`}>
                      <span className="min-w-0 flex-1 truncate">{s.title || 'Untitled'}</span>
                      <span className="shrink-0 text-[12px] text-faint">{shortAgo(s.updated)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {!sessions.length && <p className="px-2 text-[13px] text-faint">No saved sessions in this folder yet.</p>}
      </nav>
      <button type="button" onClick={onSettings} aria-current={settingsOpen ? 'page' : undefined}
        className={`mt-2 flex items-center gap-2.5 rounded-control border-t border-border px-2.5 pt-3 pb-2 text-left text-[14px] ${settingsOpen ? 'font-medium text-text' : 'text-muted hover:text-text'}`}>
        <SettingsIcon size={16} />Settings
      </button>
    </aside>
  );
}

function ProjectPicker({ cwd, name, onProject }: { cwd: string | null; name: string | null; onProject: (cwd: string) => void }) {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    api.projects().then((r) => setProjects(r.projects)).catch(() => {});
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  return (
    <div ref={wrap} className="relative mt-3">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} title={cwd ?? undefined}
        className="flex w-full items-center gap-2.5 rounded-control border border-border bg-surface px-3 py-2 text-left font-mono text-[13px] hover:border-gold">
        <FolderOpen size={15} className="shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate">{name ?? '…'}</span><ChevronsUpDown size={14} className="text-faint" />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-card border border-border bg-surface p-1.5 shadow-composer"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } }}>
          <ul role="listbox" aria-label="Projects">
            {projects.map((p) => (
              <li key={p.cwd}>
                <button type="button" role="option" aria-selected={p.cwd === cwd} onClick={() => { setOpen(false); if (p.cwd !== cwd) onProject(p.cwd); }}
                  className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left hover:bg-gold-tint">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px]">{p.name}</span>
                    <span className="block truncate font-mono text-[11.5px] text-faint">{p.cwdShort}</span>
                  </span>
                  {p.cwd === cwd && <Check size={14} className="text-gold-text" />}
                </button>
              </li>
            ))}
          </ul>
          <OpenFolder onOpen={(dir) => { setOpen(false); onProject(dir); }} />
        </div>
      )}
    </div>
  );
}

/** "Open another folder…": the web app has no folder picker, so it takes a path (platform.pickFolder later). */
export function OpenFolder({ onOpen, compact = true }: { onOpen: (cwd: string) => void; compact?: boolean }) {
  const [editing, setEditing] = useState(!compact);
  const [path, setPath] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const p = path.trim();
    if (!p) return;
    setBusy(true); setErr(null);
    try {
      const r = await api.listSessions(p); // checks the folder exists
      onOpen(r.cwd);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="mt-1 flex w-full items-center gap-2 border-t border-border px-2.5 pt-2.5 pb-1.5 text-[13px] font-medium text-gold-text">
        <FolderPlus size={14} />Open another folder…
      </button>
    );
  }
  return (
    <form className={`${compact ? 'mt-1 border-t border-border px-1 pt-2' : ''}`} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label htmlFor="open-folder" className="sr-only">Folder path</label>
      <div className="flex gap-1.5">
        <input id="open-folder" autoFocus value={path} onChange={(e) => setPath(e.target.value)} placeholder="~/projects/my-app"
          className="min-w-0 flex-1 rounded-control border border-border bg-bg px-2.5 py-1.5 font-mono text-[13px] outline-none focus:border-gold" />
        <button type="submit" disabled={busy || !path.trim()} className="rounded-control bg-primary px-3 text-[13px] font-medium text-on-primary disabled:opacity-40">Open</button>
      </div>
      {err && <p role="alert" className="mt-1.5 text-[12px] text-danger">{err}</p>}
    </form>
  );
}

/** The narrow window's icon rail (11): logo, New session, sessions, Settings. */
export function Rail({ onNew, onSessions, onSettings, settingsOpen }: { onNew: () => void; onSessions: () => void; onSettings: () => void; settingsOpen: boolean }) {
  const btn = 'flex h-10 w-10 items-center justify-center rounded-control text-muted hover:bg-surface hover:text-text';
  return (
    <nav aria-label="App" className="flex w-14 shrink-0 flex-col items-center gap-2 border-r border-border bg-sidebar py-4">
      <LogoMark size={28} title="HeireisCode" />
      <button type="button" onClick={onNew} aria-label="New session" title="New session" className={`${btn} mt-3 bg-gold-tint text-text`}><Plus size={18} /></button>
      <button type="button" onClick={onSessions} aria-label="Sessions" title="Sessions" className={btn}><MessageSquare size={18} /></button>
      <span className="flex-1" />
      <button type="button" onClick={onSettings} aria-label="Settings" title="Settings" aria-current={settingsOpen ? 'page' : undefined} className={`${btn} ${settingsOpen ? 'text-text' : ''}`}><SettingsIcon size={18} /></button>
    </nav>
  );
}
