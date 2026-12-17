// The session screen (02, 03, 20a–b): sidebar, top bar, conversation, status strip and composer.
import { useEffect, useState } from 'react';
import { hasToken } from './api';
import { useSession } from './session';
import { Wordmark } from './components/Logo';
import { PlanBanner, Sidebar, TopBar, UltraBanner } from './components/Shell';
import { Conversation } from './components/Conversation';
import { StatusStrip } from './components/StatusStrip';
import { Composer } from './components/Composer';
import { PermissionCard } from './components/Approval';

export default function App() {
  const [generation, setGeneration] = useState(0);
  if (!hasToken()) return <NoToken />;
  return <SessionView key={generation} onNew={() => setGeneration((g) => g + 1)} />;
}

function SessionView({ onNew }: { onNew: () => void }) {
  const s = useSession();
  const { info, state } = s;

  // Esc stops the reply (popovers and dialogs that handle Esc call preventDefault first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && state.running) { e.preventDefault(); s.stop(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.running, s.stop]);

  if (s.fatal) return <Centered title="Couldn't start a session" body={s.fatal} />;

  const firstUser = state.items.find((i) => i.kind === 'user');
  const title = info?.title ?? (firstUser?.kind === 'user' ? firstUser.text.replace(/\s+/g, ' ').slice(0, 80) : 'New session');
  const mode = state.mode ?? info?.mode ?? null;
  const permission = state.pending.find((r) => r.type === 'permission_request');
  const plan = state.pending.find((r) => r.type === 'plan_request');
  const noKey = info?.provider && !info.provider.available
    ? `${info.provider.name} has no API key yet. Run "h-chat login" in a terminal, then reload.` : null;

  return (
    <div className="flex h-full">
      <Sidebar folder={info?.folder ?? null} onNew={onNew} />
      <main className="flex min-w-0 flex-1 flex-col">
        <TopBar title={title} cwd={info?.cwdShort ?? null} branch={info?.branch ?? null} status={s.status} />
        {mode === 'plan' && <PlanBanner />}
        {mode === 'ultracode' && <UltraBanner />}
        <Conversation items={state.items} running={state.running} sessionId={info?.id ?? null} pendingIds={state.pending.map((r) => r.id)}
          empty={(
            <div className="py-20 text-center">
              <h2 className="font-display text-[28px] font-semibold">What should we build?</h2>
              <p className="mt-2 text-muted">HeireisCode reads, edits and runs code in <span className="font-mono text-[14px]">{info?.cwdShort ?? 'this folder'}</span>.</p>
            </div>
          )} />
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
            : (
              <Composer
                running={state.running && !plan} busy={s.sending} queue={s.queue}
                mode={mode} model={state.model ?? info?.model ?? null}
                disabled={noKey}
                placeholder={plan ? 'Ask to refine the plan, or type a follow-up…' : undefined}
                onModeChange={s.setMode}
                onSend={(text) => (plan ? s.refinePlan(plan.id, text) : s.send(text))}
                onQueue={s.enqueue} onUnqueue={s.unqueue} onStop={s.stop} />
            )}
        </div>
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
