// The proposed plan (screen 05). It stays in the conversation; once answered it shows the outcome.
// Keys while it waits: 1 approve and auto-accept edits, 2 approve and ask before each edit,
// 3 keep planning. Typing in the composer and sending also keeps planning, with that text as
// the change to make.
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Map as MapIcon, PencilLine } from 'lucide-react';
import { api, ApiError } from '../api';
import type { Item } from '../transcript';
import { Markdown } from './Markdown';
import { Kbd, useNumberKeys } from './Approval';
import { platform } from '../platform';

type PlanItem = Extract<Item, { kind: 'plan' }>;

const OUTCOME: Record<string, { text: string; tone: string }> = {
  auto: { text: 'Approved · edits run without asking (Auto mode)', tone: 'text-success' },
  manual: { text: 'Approved · you approve each edit (Manual mode)', tone: 'text-success' },
  keep: { text: 'Not approved · still planning', tone: 'text-muted' },
};

export function PlanCard({ item, sessionId, waiting }: { item: PlanItem; sessionId: string | null; waiting: boolean }) {
  const [busy, setBusy] = useState(false);
  const [refining, setRefining] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const card = useRef<HTMLElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const open = waiting && item.choice === null && !!sessionId;

  useEffect(() => { if (open) first.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => { if (refining) box.current?.focus(); }, [refining]);

  const answer = async (choice: string, text = '') => {
    if (!sessionId || busy) return;
    setBusy(true);
    try { await api.answer(sessionId, item.id, choice, text); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); setBusy(false); }
  };
  useNumberKeys(card, [() => answer('auto'), () => answer('manual'), () => setRefining(true)], open && !refining);

  const outcome = item.choice ? OUTCOME[item.choice] : null;
  return (
    <section ref={card} aria-label="Proposed plan" className="relative overflow-hidden rounded-card border border-border bg-surface">
      <span className="absolute inset-y-0 left-0 w-1 bg-plan" aria-hidden />
      <header className="flex items-center gap-2.5 border-b border-border px-6 py-3.5">
        <MapIcon size={17} className="text-plan" />
        <h2 className="font-display text-[16px] font-semibold">Proposed plan</h2>
        {item.file && (
          <button type="button" title={item.file} aria-label="Copy the plan file's path"
            onClick={async () => { if (await platform.copy(item.file!)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-[12px] text-muted hover:bg-sidebar hover:text-text">
            {copied ? <Check size={13} /> : <Copy size={13} />}Plan file
          </button>
        )}
        <span className={`${item.file ? '' : 'ml-auto'} rounded-full bg-plan-tint px-2.5 py-0.5 text-[12px] font-medium text-plan`}>Read-only draft</span>
      </header>
      <div className="max-h-[560px] overflow-y-auto px-6 py-4 text-[15px] leading-[1.7]">
        <Markdown text={item.markdown} />
      </div>
      <footer className="border-t border-border px-6 py-4">
        {outcome ? (
          <p className={`flex items-center gap-2 text-[14px] font-medium ${outcome.tone}`}>
            {item.choice === 'keep' ? <PencilLine size={15} /> : <Check size={15} />}{outcome.text}
          </p>
        ) : !open ? (
          <p className="text-[14px] text-muted">Waiting…</p>
        ) : refining ? (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void answer('keep', feedback); }}>
            <label htmlFor={`pf-${item.id}`} className="sr-only">What should change in the plan?</label>
            <input id={`pf-${item.id}`} ref={box} value={feedback} onChange={(e) => setFeedback(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setRefining(false); } }}
              placeholder="What should change in the plan? (Enter with nothing to stop here)"
              className="min-w-[280px] flex-1 rounded-control border border-border bg-bg px-3 py-2 text-[14px] outline-none focus:border-plan" />
            <button type="submit" disabled={busy} className="rounded-control bg-plan px-4 py-2 text-[14px] font-medium text-surface disabled:opacity-50">
              {feedback.trim() ? 'Revise the plan' : 'Stop here'}
            </button>
            <button type="button" onClick={() => setRefining(false)} className="rounded-control px-3 py-2 text-[14px] text-muted hover:text-text">Back</button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button ref={first} type="button" disabled={busy} onClick={() => answer('auto')}
              className="inline-flex items-center gap-2.5 rounded-control bg-plan px-4 py-2 text-[14px] font-medium text-surface disabled:opacity-50">
              Approve and auto-accept edits<kbd className="font-mono text-[11px] text-surface/70">1</kbd>
            </button>
            <button type="button" disabled={busy} onClick={() => answer('manual')}
              className="inline-flex items-center gap-2.5 rounded-control border border-border bg-surface px-4 py-2 text-[14px] font-medium hover:border-plan disabled:opacity-50">
              Approve, ask before each edit<Kbd>2</Kbd>
            </button>
            <button type="button" disabled={busy} onClick={() => setRefining(true)}
              className="inline-flex items-center gap-2.5 rounded-control px-3 py-2 text-[14px] font-medium hover:bg-sidebar disabled:opacity-50">
              Keep planning<Kbd>3</Kbd>
            </button>
          </div>
        )}
        {err && <p role="alert" className="mt-2 text-[13px] text-danger">{err}</p>}
      </footer>
    </section>
  );
}
