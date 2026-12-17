// States (10, 20c–f): retry countdown, lost connection, update available, no key for this model,
// an empty project folder.
import { useEffect, useState } from 'react';
import { Clock, FolderOpen, KeyRound, WifiOff, X } from 'lucide-react';
import { api } from '../api';

/** Rate limited or a failed request: "retrying in 7s" with a draining bar (10b). */
export function RetryBanner({ until, reason, provider, skew }: { until: number; reason: string; provider: string | null; skew: number }) {
  const [now, setNow] = useState(() => Date.now() + skew);
  const [total] = useState(() => Math.max(1, until - (Date.now() + skew)));
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + skew), 250); return () => clearInterval(t); }, [skew]);
  const left = Math.max(0, until - now);
  const limited = /429|rate|too many/i.test(reason);
  return (
    <div role="status" className="mb-2 overflow-hidden rounded-card border border-gold/50 bg-gold-tint">
      <div className="flex items-center gap-3 px-4 py-2.5 text-[14px] text-gold-text">
        <Clock size={16} />
        <span className="min-w-0 flex-1 truncate">{limited ? `Rate limited${provider ? ` by ${provider}` : ''}` : reason} · retrying in {Math.ceil(left / 1000)}s</span>
        <span className="shrink-0 text-[12px]">Auto-retry · Esc to stop</span>
      </div>
      <div className="h-1 bg-gold/20"><div className="h-full bg-gold-text transition-[width] duration-200" style={{ width: `${(left / total) * 100}%` }} /></div>
    </div>
  );
}

/** The event stream dropped (10d). closed: the server refused us (restarted, so the token changed). */
export function DisconnectedBanner({ closed, onRetry }: { closed: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="mb-2 flex items-center gap-3 rounded-card border border-danger/30 bg-danger-tint px-4 py-3 text-[14px] text-danger">
      <WifiOff size={17} className="shrink-0" />
      <span className="flex-1">{closed ? 'h-chat web stopped or restarted. Start it again and open the new link it prints.' : 'Lost connection to h-chat web on this computer. Reconnecting…'}</span>
      {!closed && <button type="button" onClick={onRetry} className="rounded-control border border-border bg-surface px-3 py-1.5 font-medium text-text">Retry</button>}
    </div>
  );
}

/** "No key for Groq. Add one in Settings to use llama-4-70b." (20e) */
export function NoKeyBanner({ provider, model, onSettings, onModel }: { provider: string; model: string; onSettings: () => void; onModel: () => void }) {
  return (
    <div role="alert" className="mb-2 flex flex-wrap items-center gap-3 rounded-card border border-danger/30 bg-danger-tint px-4 py-3 text-[14px] text-danger">
      <KeyRound size={17} className="shrink-0" />
      <span className="min-w-0 flex-1">No key for {provider}. Add one in Settings to use {model}, or pick another model.</span>
      <button type="button" onClick={onModel} className="rounded-control border border-border bg-surface px-3 py-1.5 font-medium text-text">Choose model</button>
      <button type="button" onClick={onSettings} className="rounded-control bg-primary px-3 py-1.5 font-medium text-on-primary">Open settings</button>
    </div>
  );
}

/** Update toast (10f): checked once per page load. The web app can't restart h-chat, so it says how. */
export function UpdateToast() {
  const [version, setVersion] = useState<string | null | false>(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { api.update().then((r) => { if (r.available) setVersion(r.version ?? ''); }).catch(() => {}); }, []);
  if (version === false || version === null || hidden) return null;
  return (
    <div role="status" className="fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 text-[14px] shadow-composer">
      <span className="h-2 w-2 rounded-full bg-gold-text" />
      <span>Update available · run <span className="font-mono text-gold-text">h-chat update</span>, then restart <span className="font-mono">h-chat web</span></span>
      <button type="button" aria-label="Dismiss" onClick={() => setHidden(true)} className="rounded-control p-1 text-muted hover:text-text"><X size={14} /></button>
    </div>
  );
}

/** An empty folder (20f). Templates are out of scope: the user describes what to build. */
export function EmptyProject({ folder }: { folder: string }) {
  return (
    <section className="mt-10 w-full rounded-card border border-border bg-surface px-8 py-8 text-center">
      <FolderOpen size={22} className="mx-auto text-muted" />
      <h2 className="mt-3 font-display text-[20px] font-semibold">This folder is empty</h2>
      <p className="mt-1 text-[14px] text-muted">Describe what to build in {folder} and HieriesCode will set it up: the stack, the first files and how to run it.</p>
    </section>
  );
}
