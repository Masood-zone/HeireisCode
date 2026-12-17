// A plain answer box for approvals, so turns can go on. The designed cards (screens 04 and 05)
// replace it in phase 3.
import { useState } from 'react';
import { api, ApiError, type ApprovalRequest, type PermissionRequest } from '../api';
import { Diff } from './Diff';

export function Approval({ sessionId, request }: { sessionId: string; request: ApprovalRequest }) {
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isPlan = request.type === 'plan_request';
  const answer = async (choice: string) => {
    setBusy(true);
    try { await api.answer(sessionId, request.id, choice, feedback); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); setBusy(false); }
  };
  return (
    <section aria-label={isPlan ? 'Plan approval' : 'Permission request'} className={`mb-3 rounded-card border bg-surface p-4 ${isPlan ? 'border-plan' : 'border-gold'}`}>
      <h2 className="font-display font-semibold">{isPlan ? 'Ready to code?' : request.title}</h2>
      {isPlan
        ? <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-control bg-code p-3 font-mono text-[13px]">{request.planMarkdown}</pre>
        : <><PreviewBody request={request} /><p className="mt-2">{request.question}</p></>}
      <input
        className="mt-3 w-full rounded-control border border-border bg-bg px-3 py-2 text-[14px]"
        placeholder={isPlan ? 'What should change in the plan? (optional)' : 'What should it do instead? (optional)'}
        value={feedback} onChange={(e) => setFeedback(e.target.value)}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {request.options.map((o, i) => (
          <button key={o.id} disabled={busy} onClick={() => answer(o.id)}
            className={`rounded-control px-3 py-1.5 text-[14px] disabled:opacity-50 ${i === 0 ? 'bg-primary text-on-primary' : 'border border-border bg-surface'}`}>
            {o.label}
          </button>
        ))}
      </div>
      {err && <p role="alert" className="mt-2 text-[13px] text-danger">{err}</p>}
    </section>
  );
}

function PreviewBody({ request }: { request: PermissionRequest }) {
  const p = request.preview;
  if (!p) return null;
  const box = 'mt-2 max-h-64 overflow-auto rounded-control border border-border bg-code';
  if (p.kind === 'edit') return <div className={box}><p className="px-3 pt-2 font-mono text-[12px] text-muted">{p.path}</p><Diff hunks={p.hunks} /></div>;
  if (p.kind === 'write' || p.kind === 'append') {
    return <div className={box}><p className="px-3 pt-2 font-mono text-[12px] text-muted">{p.path}</p><Diff hunks={[{ startLine: p.startLine, old: '', new: p.lines.join('\n') }]} maxRows={40} /></div>;
  }
  const text = p.kind === 'path' ? p.path
    : p.kind === 'search' ? `/${p.pattern}/ in ${p.path}${p.glob ? ` (${p.glob})` : ''}`
    : p.kind === 'move' ? `${p.from} → ${p.to}`
    : p.kind === 'command' ? p.command + (p.note ? `\n\n${p.note}` : '')
    : p.kind === 'url' ? p.url : `"${p.query}"`;
  return <pre className={`${box} p-3 font-mono text-[13px] whitespace-pre-wrap`}>{text}</pre>;
}
