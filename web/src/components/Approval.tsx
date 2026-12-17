// The permission card (screen 04). It takes the composer's place while the agent waits.
// Keys: 1 allow once, 2 don't ask again, 3 deny and say what to do instead. They work while focus
// is on the card or the page, never while typing in a text field.
import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { api, ApiError, type Mode, type PermissionRequest, type Preview } from '../api';
import { Diff } from './Diff';

/** "Allow HeireisCode to run this command?" from the request's tool and subject. */
export function permissionTitle(r: PermissionRequest): string {
  const p = r.preview;
  const subject = r.subject ?? '';
  const what = (() => {
    switch (r.tool) {
      case 'run_command': return 'run this command';
      case 'write_file': return `${p?.kind === 'write' && p.exists ? 'overwrite' : 'create'} ${subject}`;
      case 'append_file': return `add ${p?.kind === 'append' ? p.total : ''} lines to ${subject}`.replace('  ', ' ');
      case 'edit_file': return `edit ${subject}`;
      case 'move_file': return `move ${subject}`;
      case 'read_file': return `read ${subject}`;
      case 'list_dir': return 'list this folder';
      case 'search': return 'search these files';
      case 'web_fetch': return `fetch a page from ${subject}`;
      case 'web_search': return 'search the web';
      default: return r.title.toLowerCase();
    }
  })();
  return `Allow HeireisCode to ${what}?`;
}

/** The line under the preview: why this asks. */
export function permissionReason(r: PermissionRequest, mode: Mode | null): string {
  const p = r.preview;
  if (p?.kind === 'command' && p.reason) return `This ${p.reason}, so Auto mode asks first.`;
  if (mode === 'manual') return 'Manual mode asks before every action.';
  if (mode === 'plan') return 'Plan mode is read-only; this asks before it reads.';
  if (r.tool === 'web_fetch') return 'Fetching from a new site asks first.';
  return 'Auto mode asks before this kind of action.';
}

export const editable = (el: Element | null) => !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== 'button') || (el as HTMLElement).isContentEditable);

/** 1/2/3 for a card while focus is on it or on nothing in particular. */
export function useNumberKeys(card: React.RefObject<HTMLElement | null>, actions: Array<(() => void) | undefined>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !/^[1-9]$/.test(e.key)) return;
      const active = document.activeElement;
      const onCard = card.current?.contains(active) ?? false;
      if (editable(active) || (!onCard && active && active !== document.body)) return;
      const act = actions[Number(e.key) - 1];
      if (act) { e.preventDefault(); act(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, actions, enabled]);
}

export function PermissionCard({ sessionId, request, mode }: { sessionId: string; request: PermissionRequest; mode: Mode | null }) {
  const [denying, setDenying] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const feedbackBox = useRef<HTMLInputElement>(null);

  useEffect(() => { first.current?.focus(); }, [request.id]);
  useEffect(() => { if (denying) feedbackBox.current?.focus(); }, [denying]);

  const answer = async (choice: string, text = '') => {
    if (busy) return;
    setBusy(true);
    try { await api.answer(sessionId, request.id, choice, text); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); setBusy(false); }
  };
  const always = request.options.find((o) => o.id === 'always');
  useNumberKeys(card, [() => answer('yes'), always ? () => answer('always') : undefined, () => setDenying(true)], !denying);

  return (
    <section ref={card} aria-label="Permission request" aria-describedby={`why-${request.id}`}
      className="relative overflow-hidden rounded-card border border-border bg-surface px-6 py-5 shadow-composer">
      <span className="absolute inset-y-0 left-0 w-1 bg-gold-text" aria-hidden />
      <h2 className="flex items-center gap-2.5 font-display text-[16px] font-semibold">
        <ShieldAlert size={18} className="text-gold-text" />{permissionTitle(request)}
      </h2>
      {request.agent && (
        <p className="mt-1 text-[13px] text-muted">
          Asked by <span className="font-medium text-gold-text">{request.agent.rank === 'cavalry' ? 'Cavalry' : 'Infantry'}</span> “{request.agent.description}”
        </p>
      )}
      <PreviewBox preview={request.preview} />
      <p id={`why-${request.id}`} className="mt-2.5 text-[14px] text-muted">{permissionReason(request, mode)}</p>

      {denying ? (
        <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void answer('no', feedback); }}>
          <label htmlFor={`fb-${request.id}`} className="sr-only">What should HeireisCode do instead?</label>
          <input id={`fb-${request.id}`} ref={feedbackBox} value={feedback} onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setDenying(false); setTimeout(() => first.current?.focus()); } }}
            placeholder="What should it do instead? (Enter with nothing to just stop)"
            className="min-w-[280px] flex-1 rounded-control border border-border bg-bg px-3 py-2 text-[14px] outline-none focus:border-gold" />
          <button type="submit" disabled={busy} className="rounded-control bg-primary px-4 py-2 text-[14px] font-medium text-on-primary disabled:opacity-50">
            {feedback.trim() ? 'Send' : 'Deny'}
          </button>
          <button type="button" onClick={() => setDenying(false)} className="rounded-control px-3 py-2 text-[14px] text-muted hover:text-text">Back</button>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button ref={first} type="button" disabled={busy} onClick={() => answer('yes')}
            className="inline-flex items-center gap-2.5 rounded-control bg-primary px-4 py-2 text-[14px] font-medium text-on-primary disabled:opacity-50">
            Allow once<Kbd dark>1</Kbd>
          </button>
          {always && (
            <button type="button" disabled={busy} onClick={() => answer('always')}
              className="inline-flex items-center gap-2.5 rounded-control border border-border bg-surface px-4 py-2 text-[14px] font-medium hover:border-gold disabled:opacity-50">
              Don't ask again for {request.kind} this session<Kbd>2</Kbd>
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setDenying(true)}
            className="inline-flex items-center gap-2.5 rounded-control px-3 py-2 text-[14px] font-medium hover:bg-sidebar disabled:opacity-50">
            Deny and say what to do<Kbd>3</Kbd>
          </button>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[13px] text-danger">{err}</p>}
    </section>
  );
}

export function Kbd({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <kbd className={`font-mono text-[11px] ${dark ? 'text-on-primary/60' : 'text-faint'}`}>{children}</kbd>;
}

function PreviewBox({ preview: p }: { preview: Preview | null }) {
  if (!p) return null;
  const box = 'mt-3.5 overflow-auto rounded-control border border-border bg-code';
  if (p.kind === 'edit') return <div className={`${box} max-h-72`}><p className="border-b border-border px-4 py-2 font-mono text-[12px] text-muted">{p.path}</p><Diff hunks={p.hunks} /></div>;
  if (p.kind === 'write' || p.kind === 'append') {
    return (
      <div className={`${box} max-h-72`}>
        <p className="border-b border-border px-4 py-2 font-mono text-[12px] text-muted">{p.path}{p.kind === 'write' && p.exists ? ' · replaces the whole file' : ''}</p>
        <Diff hunks={[{ startLine: p.startLine, old: '', new: p.lines.join('\n') }]} maxRows={60} />
        {p.total > p.lines.length && <p className="px-4 py-1 font-mono text-[12px] text-faint">… {p.total - p.lines.length} more lines</p>}
      </div>
    );
  }
  const text = p.kind === 'path' ? p.path
    : p.kind === 'search' ? `/${p.pattern}/ in ${p.path}${p.glob ? ` (${p.glob})` : ''}`
    : p.kind === 'move' ? `${p.from}  →  ${p.to}`
    : p.kind === 'command' ? p.command
    : p.kind === 'url' ? p.url : `"${p.query}"`;
  return <pre className={`${box} max-h-56 px-4 py-3 font-mono text-[13px] whitespace-pre-wrap break-all`}>{text}</pre>;
}
