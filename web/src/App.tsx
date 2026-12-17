// Phase 1: a bare page that proves the bridge. It opens a session, sends a prompt, shows the
// streamed reply and tool rows, answers approvals and can stop a turn. The screens' real
// layout (sidebar, message blocks, cards) arrives in phases 2–4.
import { useEffect, useReducer, useRef, useState } from 'react';
import { api, ApiError, hasToken, subscribe, type ApprovalRequest, type SessionInfo, type StreamStatus } from './api';
import { initialState, reduce, type Item } from './transcript';
import { Wordmark } from './components/Logo';

export default function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(hasToken() ? null : 'no-token');
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [state, dispatch] = useReducer(reduce, initialState);

  useEffect(() => {
    if (!hasToken()) return;
    let stop = () => {};
    let cancelled = false;
    api.createSession()
      .then((s) => {
        if (cancelled) return;
        setSession(s);
        stop = subscribe(s.id, dispatch, setStatus);
      })
      .catch((e: unknown) => setFatal(e instanceof Error ? e.message : String(e)));
    return () => { cancelled = true; stop(); };
  }, []);

  if (fatal === 'no-token') return <NoToken />;
  if (fatal) return <Centered title="Couldn't start a session" body={fatal} />;

  const mode = state.mode ?? session?.mode;
  const model = state.model ?? session?.model;

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-border px-6">
        <Wordmark />
        <div className="ml-auto flex items-center gap-3 text-[13px] text-muted">
          {model && <span className="font-mono">{model}</span>}
          {mode && <span className="rounded-control border border-border bg-surface px-2 py-0.5 capitalize">{mode}</span>}
          <span className="flex items-center gap-1.5" title={`Connection: ${status}`}>
            <span className={`h-2 w-2 rounded-full ${status === 'open' ? 'bg-success' : status === 'closed' ? 'bg-danger' : 'bg-gold'}`} />
            {status === 'open' ? 'Connected' : status === 'closed' ? 'Disconnected' : 'Connecting…'}
          </span>
        </div>
      </header>

      <Transcript items={state.items} running={state.running} cwd={session?.cwd} />

      <div className="mx-auto w-full max-w-3xl shrink-0 px-6 pb-6">
        {session?.provider && !session.provider.available && (
          <p className="mb-3 rounded-card border border-border bg-gold-tint px-4 py-3 text-[14px]">
            {session.provider.name} has no API key yet. Run <code className="font-mono">h-chat login</code> in a terminal, then reload.
          </p>
        )}
        {state.error && <p role="alert" className="mb-3 rounded-card bg-danger-tint px-4 py-3 text-[14px] text-danger">{state.error}</p>}
        {session && state.pending.map((r) => <Approval key={r.id} sessionId={session.id} request={r} />)}
        {session && <Composer sessionId={session.id} running={state.running} />}
      </div>
    </div>
  );
}

function Transcript({ items, running, cwd }: { items: Item[]; running: boolean; cwd?: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [items, running]);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-8">
        {!items.length && (
          <div className="py-16 text-center">
            <h1 className="font-display text-[28px] font-semibold">What should we build?</h1>
            {cwd && <p className="mt-2 font-mono text-[13px] text-faint">{cwd}</p>}
          </div>
        )}
        {items.map((it) => <Row key={it.key} item={it} />)}
        {running && <p className="text-[13px] text-faint">Working…</p>}
        <div ref={end} />
      </div>
    </main>
  );
}

function Row({ item }: { item: Item }) {
  switch (item.kind) {
    case 'user':
      return <div className="self-end whitespace-pre-wrap rounded-card bg-sidebar px-4 py-3">{item.text}</div>;
    case 'assistant':
      return (
        <div>
          {item.thinking && <p className="mb-2 whitespace-pre-wrap text-[13px] italic text-faint">{item.thinking}</p>}
          <div className="whitespace-pre-wrap">{item.text}{item.streaming && <span className="ml-0.5 animate-pulse text-gold">▍</span>}</div>
        </div>
      );
    case 'tool':
      return (
        <div className="rounded-control border border-border bg-surface px-3 py-2 font-mono text-[13px]">
          <span className={item.isError ? 'text-danger' : 'text-gold-text'}>{item.name}</span>
          {item.summary === null ? <span className="text-faint"> · running…</span> : <span className="whitespace-pre-wrap text-muted"> · {item.summary}</span>}
        </div>
      );
    case 'notice':
      return <p className={`text-[13px] ${item.level === 'error' ? 'text-danger' : item.level === 'warn' ? 'text-gold-text' : 'text-faint'}`}>{item.text}</p>;
  }
}

/** A minimal answer box for approvals. The designed cards (screens 04 and 05) come in phase 3. */
function Approval({ sessionId, request }: { sessionId: string; request: ApprovalRequest }) {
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
        : <>
            <PreviewText request={request} />
            <p className="mt-2">{request.question}</p>
          </>}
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

function PreviewText({ request }: { request: Extract<ApprovalRequest, { type: 'permission_request' }> }) {
  const p = request.preview;
  if (!p) return null;
  let text: string;
  switch (p.kind) {
    case 'path': text = p.path; break;
    case 'search': text = `/${p.pattern}/ in ${p.path}${p.glob ? ` (${p.glob})` : ''}`; break;
    case 'write': case 'append': text = `${p.path}\n\n${p.lines.slice(0, 20).join('\n')}${p.total > 20 ? `\n… ${p.total - 20} more lines` : ''}`; break;
    case 'edit': text = `${p.path}\n\n${p.hunks.map((h) => `- ${h.old.split('\n').join('\n- ')}\n+ ${h.new.split('\n').join('\n+ ')}`).join('\n\n')}`; break;
    case 'move': text = `${p.from} → ${p.to}`; break;
    case 'command': text = p.command + (p.note ? `\n\n${p.note}` : ''); break;
    case 'url': text = p.url; break;
    case 'query': text = `"${p.query}"`; break;
  }
  return <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-control bg-code p-3 font-mono text-[13px]">{text}</pre>;
}

function Composer({ sessionId, running }: { sessionId: string; running: boolean }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    const t = text.trim();
    if (!t || running) return;
    setErr(null);
    try { await api.prompt(sessionId, t); setText(''); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const stop = () => { api.interrupt(sessionId).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e))); };
  return (
    <form className="rounded-composer border border-border bg-surface p-3 shadow-composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label htmlFor="prompt" className="sr-only">Message</label>
      <textarea
        id="prompt" rows={3} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
        placeholder="Ask HeireisCode to read, change or explain code…"
        className="block w-full resize-none bg-transparent px-1 outline-none placeholder:text-faint"
      />
      <div className="mt-2 flex items-center gap-2">
        {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
        <span className="ml-auto text-[12px] text-faint">Enter to send · Shift+Enter for a new line</span>
        {running
          ? <button type="button" onClick={stop} className="rounded-control border border-border px-3 py-1.5 text-[14px]">Stop</button>
          : <button type="submit" disabled={!text.trim()} className="rounded-control bg-primary px-4 py-1.5 text-[14px] text-on-primary disabled:opacity-40">Send</button>}
      </div>
    </form>
  );
}

function NoToken() {
  return <Centered title="Open HeireisCode from your terminal" body={'Run "h-chat web" in your project folder and open the link it prints. The link carries a private key for this run, so a bookmark or a copied address won\'t work.'} />;
}

function Centered({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark size={40} />
      <h1 className="font-display text-[22px] font-semibold">{title}</h1>
      <p className="max-w-md text-muted">{body}</p>
    </div>
  );
}
