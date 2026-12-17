// HeireisCode: sidebar + one session. A new session shows the home screen (01) until its first
// message; then the conversation (02, 03, 20a–b) with its cards (04, 05). No key yet: first run (13).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { hasToken } from './api';
import { useSession, type SessionTarget } from './session';
import { Wordmark } from './components/Logo';
import { PlanBanner, TopBar, UltraBanner } from './components/Shell';
import { Sidebar } from './components/Sidebar';
import { Home } from './components/Home';
import { Conversation } from './components/Conversation';
import { StatusStrip } from './components/StatusStrip';
import { Composer, type ComposerHandle } from './components/Composer';
import { PermissionCard } from './components/Approval';
import { ModelPicker, modelLabel } from './components/ModelPicker';
import { FirstRun } from './components/FirstRun';

interface Target extends SessionTarget { key: number }

export default function App() {
  const [target, setTarget] = useState<Target>({ key: 0, cwd: null, resume: null });
  const go = useCallback((t: SessionTarget) => setTarget((cur) => ({ key: cur.key + 1, cwd: t.cwd ?? null, resume: t.resume ?? null })), []);
  if (!hasToken()) return <NoToken />;
  return <SessionView key={target.key} target={target} go={go} />;
}

function SessionView({ target, go }: { target: Target; go: (t: SessionTarget) => void }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const s = useSession(target, () => setRefreshKey((k) => k + 1));
  const { info, state } = s;
  const [picker, setPicker] = useState(false);
  const [dragging, setDragging] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const drag = useRef(0);

  // Esc stops the reply (popovers and dialogs that handle Esc call preventDefault first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && state.running) { e.preventDefault(); s.stop(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.running, s.stop]);

  if (s.fatal) return <Centered title="Couldn't open the session" body={s.fatal} />;

  const cwd = info?.cwd ?? null;
  const newSession = () => go({ cwd });
  const mode = state.mode ?? info?.mode ?? null;
  const modelSpec = state.model ?? info?.model ?? null;
  const permission = state.pending.find((r) => r.type === 'permission_request');
  const plan = state.pending.find((r) => r.type === 'plan_request');
  const firstUser = state.items.find((i) => i.kind === 'user');
  const title = info?.title ?? (firstUser?.kind === 'user' && firstUser.text ? firstUser.text.split('\n')[0].replace(/\s+/g, ' ').slice(0, 80) : 'New session');
  const needsKey = !!info?.provider && !info.provider.available;
  const home = !!info && !state.items.length && !state.running && !s.sending;
  const modelName = modelSpec ? modelLabel(modelSpec.slice(modelSpec.indexOf(':') + 1)) : null;

  const composerEl = info && (
    <div className="relative">
      {picker && <ModelPicker below={home} info={{ ...info, model: modelSpec ?? info.model }} onClose={() => setPicker(false)} onChanged={(next) => s.setInfo(next)} />}
      <Composer
        ref={composer} sessionId={info.id} big={home}
        running={state.running && !plan} busy={s.sending} queue={s.queue}
        mode={mode} model={modelName}
        placeholder={plan ? 'Ask to refine the plan, or type a follow-up…' : undefined}
        onModeChange={s.setMode} onOpenModel={() => setPicker(true)} onNewSession={newSession}
        onSend={(text, attachments) => (plan ? s.refinePlan(plan.id, text) : s.send(text, attachments))}
        onQueue={s.enqueue} onUnqueue={s.unqueue} onStop={s.stop} />
    </div>
  );

  return (
    <div className="flex h-full">
      <Sidebar cwd={cwd} folderName={info?.folder ?? null} currentId={state.items.length ? info?.id ?? null : null} refreshKey={refreshKey}
        onNew={newSession} onOpen={(id) => go({ cwd, resume: id })} onProject={(dir) => go({ cwd: dir })} />
      <main className="relative flex min-w-0 flex-1 flex-col"
        onDragEnter={(e) => { if (!e.dataTransfer.types.includes('Files') || needsKey) return; drag.current++; setDragging(true); }}
        onDragLeave={() => { drag.current = Math.max(0, drag.current - 1); if (!drag.current) setDragging(false); }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); drag.current = 0; setDragging(false); if (e.dataTransfer.files.length) composer.current?.addFiles(e.dataTransfer.files); }}>
        {needsKey ? (
          <FirstRun preferred={info?.provider?.id ?? null} onConnected={() => void s.refresh()} />
        ) : home ? (
          <>
            <div className="flex h-16 shrink-0 items-center justify-end px-6">
              {modelName && (
                <button type="button" onClick={() => setPicker(true)} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium hover:border-gold">
                  <span className="h-2 w-2 rounded-full bg-gold-text" />{modelName} · {info?.provider?.name}
                </button>
              )}
            </div>
            <Home folder={info?.folder ?? ''} cwd={cwd} composer={composerEl} onProject={(dir) => go({ cwd: dir })}
              onSuggest={(t) => composer.current?.setText(t)} />
            {s.sendError && <p role="alert" className="mx-auto mb-6 max-w-[760px] rounded-card bg-danger-tint px-4 py-3 text-[14px] text-danger">{s.sendError}</p>}
          </>
        ) : (
          <>
            <TopBar title={title} cwd={info?.cwdShort ?? null} branch={info?.branch ?? null} status={s.status} />
            {mode === 'plan' && <PlanBanner />}
            {mode === 'ultracode' && <UltraBanner />}
            <Conversation items={state.items} running={state.running} sessionId={info?.id ?? null} pendingIds={state.pending.map((r) => r.id)} empty={null} />
            <div className="mx-auto w-full max-w-[880px] shrink-0 px-8 pb-6">
              {(state.error || s.sendError) && (
                <p role="alert" className="mb-3 rounded-card border border-danger/20 bg-danger-tint px-4 py-3 text-[14px] text-danger">{state.error ?? s.sendError}</p>
              )}
              {state.running && (
                <StatusStrip activity={state.activity} turnStart={state.turnStart} outChars={state.outChars} skew={s.skew}
                  waiting={permission ? 'Waiting for your approval…' : plan ? 'Waiting for you to approve the plan…' : null} />
              )}
              {/* A permission card takes the composer's place until it is answered (screen 04). */}
              {info && permission?.type === 'permission_request'
                ? <PermissionCard key={permission.id} sessionId={info.id} request={permission} mode={mode} />
                : composerEl}
            </div>
          </>
        )}
        {dragging && (
          <div className="pointer-events-none absolute inset-4 z-40 flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-gold-text bg-gold-tint/90">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-surface"><ImagePlus size={24} className="text-gold-text" /></span>
            <p className="mt-4 font-display text-[18px] font-semibold">Drop files to attach</p>
            <p className="mt-1 text-[14px] text-muted">Images go to the model as pictures; text files as text</p>
          </div>
        )}
      </main>
    </div>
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
