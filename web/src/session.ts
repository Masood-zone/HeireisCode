// One open session: its event stream, the transcript, the client-side queue and stop.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { api, subscribe, type AgentEvent, type Attachments, type Mode, type SessionInfo, type StreamStatus } from './api';
import { DISMISS_ASIDE, initialState, reduce } from './transcript';
import { forgetSession, rememberSession } from './lastSession';

/** What to send next from the queue: one /command alone, or every message up to the next command, joined (as the CLI does). */
export function nextQueued(queue: string[]): [string, string[]] {
  if (queue[0].startsWith('/')) return [queue[0], queue.slice(1)];
  const n = queue.findIndex((m) => m.startsWith('/'));
  const take = n === -1 ? queue.length : n;
  return [queue.slice(0, take).join('\n\n'), queue.slice(take)];
}

export interface SessionTarget { cwd?: string | null; resume?: string | null }

export function useSession(target: SessionTarget = {}, onTurnEnd?: () => void) {
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [state, dispatchRaw] = useReducer(reduce, initialState);
  const [queue, setQueue] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [skew, setSkew] = useState(0); // server clock minus ours, for live timers
  const lastStop = useRef(0);
  const turnEnded = useRef(onTurnEnd);
  turnEnded.current = onTurnEnd;
  const idRef = useRef<string | null>(null);
  const stopStream = useRef<() => void>(() => {});
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Re-read the session soon (usage, title, mode and model change after these events). */
  const refreshSoon = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      const id = idRef.current;
      if (id) api.getSession(id).then(setInfo).catch(() => {});
    }, 150);
  }, []);

  const dispatch = useCallback((e: AgentEvent) => {
    if (e.at) setSkew(e.at - Date.now());
    if (e.type === 'turn_start' || e.type === 'turn_error') setSending(false);
    if (e.type === 'turn_end' || e.type === 'turn_error') turnEnded.current?.();
    if (['turn_end', 'turn_error', 'compacted', 'rewound', 'mode', 'model', 'busy', 'title', 'transcript_reset'].includes(e.type)) refreshSoon();
    dispatchRaw(e);
  }, [refreshSoon]);

  const open = useCallback(async () => {
    const cwd = target.cwd ?? null;
    let s;
    try {
      s = await api.createSession({ cwd: cwd ?? undefined, resume: target.resume ?? undefined });
    } catch (e) {
      // The saved session could no longer be opened (deleted or unreadable): start a fresh one
      // instead of leaving the page on an error screen.
      if (!target.resume) throw e;
      forgetSession(cwd);
      s = await api.createSession({ cwd: cwd ?? undefined });
      dispatch({ type: 'notice', seq: 0, at: Date.now(), level: 'warn', text: 'That session could no longer be opened, so a new one started.' } as AgentEvent);
    }
    idRef.current = s.id;
    if (target.resume) rememberSession(s.cwd ?? cwd, s.id);
    else forgetSession(cwd);
    setInfo(s);
    return s;
  }, [target.cwd, target.resume, dispatch]);

  /** Re-read the session (after a key is added, a model or setting changes). */
  const refresh = useCallback(async () => {
    if (!info) return;
    try { setInfo(await api.getSession(info.id)); } catch { /* keep what we have */ }
  }, [info]);

  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    open().then((s) => { if (!cancelled) { stop = subscribe(s.id, dispatch, setStatus); stopStream.current = stop; } })
      .catch((e: unknown) => setFatal(e instanceof Error ? e.message : String(e)));
    return () => { cancelled = true; stop(); };
  }, [open, dispatch]);

  const send = useCallback(async (text: string, attachments: Attachments = {}): Promise<boolean> => {
    if (!info) return false;
    setSendError(null);
    setSending(true);
    try { await api.prompt(info.id, text, attachments); return true; }
    catch (e) { setSending(false); setSendError(e instanceof Error ? e.message : String(e)); return false; }
  }, [info]);

  /** Stop the reply. A second stop within 3 s abandons a turn that ignores the first. */
  const stop = useCallback(() => {
    if (!info || !state.running) return;
    const force = Date.now() - lastStop.current < 3000;
    lastStop.current = Date.now();
    api.interrupt(info.id, force).catch((e: unknown) => setSendError(e instanceof Error ? e.message : String(e)));
  }, [info, state.running]);

  // When a reply finishes on its own, send what was queued. After a stop, keep the queue.
  useEffect(() => {
    if (state.running || sending || !queue.length || state.stopped || state.pending.length || !info) return;
    const [text, rest] = nextQueued(queue);
    setQueue(rest);
    void send(text);
  }, [state.running, state.stopped, state.pending.length, sending, queue, info, send]);

  /** Reconnect the event stream now (the Retry button on the disconnected banner). */
  const reconnect = useCallback(() => {
    const id = idRef.current;
    if (!id) return;
    stopStream.current();
    stopStream.current = subscribe(id, dispatch, setStatus);
    refreshSoon();
  }, [dispatch, refreshSoon]);

  const setMode = useCallback((mode: Mode) => {
    if (!info) return;
    api.setMode(info.id, mode).catch((e: unknown) => setSendError(e instanceof Error ? e.message : String(e)));
  }, [info]);

  /** Sending while a plan waits keeps planning, with the text as the change to make. */
  const refinePlan = useCallback(async (requestId: string, text: string): Promise<boolean> => {
    if (!info) return false;
    try { await api.answer(info.id, requestId, 'keep', text); return true; }
    catch (e) { setSendError(e instanceof Error ? e.message : String(e)); return false; }
  }, [info]);

  /** Hide the side question card (the server keeps nothing of it). */
  const dismissAside = useCallback(() => dispatchRaw(DISMISS_ASIDE), []);

  const enqueue = useCallback((text: string) => setQueue((q) => [...q, text]), []);
  const unqueue = useCallback((i: number) => {
    const taken = queue[i];
    setQueue((q) => q.filter((_, j) => j !== i));
    return taken;
  }, [queue]);

  return { dismissAside, info, setInfo, refresh, reconnect, fatal, status, state, queue, sending, sendError, setSendError, skew, send, stop, enqueue, unqueue, setMode, refinePlan };
}
