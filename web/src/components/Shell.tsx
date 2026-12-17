import type { ReactNode } from 'react';
import { FolderOpen, GitBranch, Plus } from 'lucide-react';
import { Wordmark } from './Logo';
import type { StreamStatus } from '../api';

/** Sidebar (01, 02, 12): wordmark, New session, the project. The session list and Settings arrive in phases 4–5. */
export function Sidebar({ folder, onNew }: { folder: string | null; onNew: () => void }) {
  return (
    <aside className="flex w-[264px] shrink-0 flex-col border-r border-border bg-sidebar px-4 py-5">
      <div className="px-2"><Wordmark size={32} /></div>
      <button type="button" onClick={onNew}
        className="mt-6 flex items-center gap-2.5 rounded-card border border-border bg-surface px-4 py-2.5 text-[15px] font-medium hover:border-gold">
        <Plus size={16} className="text-gold" />New session
      </button>
      {folder && (
        <div className="mt-4 flex items-center gap-2.5 px-3 py-2 font-mono text-[13px] text-muted" title="Project folder">
          <FolderOpen size={16} />{folder}
        </div>
      )}
    </aside>
  );
}

export function TopBar({ title, cwd, branch, status }: { title: string; cwd: string | null; branch: string | null; status: StreamStatus }) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-6">
      <h1 className="min-w-0 truncate font-display text-[18px] font-semibold">{title}</h1>
      {cwd && <Chip icon={null} mono title={cwd}>{cwd}</Chip>}
      {branch && <Chip icon={<GitBranch size={13} />} mono title="Git branch">{branch}</Chip>}
      <span className="ml-auto flex items-center gap-2 text-[13px] text-muted" title={`Connection: ${status}`}>
        {status !== 'open' && (
          <>
            <span className={`h-2 w-2 rounded-full ${status === 'closed' ? 'bg-danger' : 'bg-gold'}`} />
            {status === 'closed' ? 'Disconnected from h-chat web' : 'Reconnecting…'}
          </>
        )}
      </span>
    </header>
  );
}

function Chip({ icon, mono, title, children }: { icon: ReactNode; mono?: boolean; title?: string; children: ReactNode }) {
  return (
    <span title={title} className={`inline-flex max-w-[320px] shrink-0 items-center gap-1.5 truncate rounded-control border border-border bg-surface px-2.5 py-1 text-[12.5px] text-muted ${mono ? 'font-mono' : ''}`}>
      {icon}<span className="truncate">{children}</span>
    </span>
  );
}
