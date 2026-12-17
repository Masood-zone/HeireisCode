// One open session: its event stream, the transcript, the client-side queue and stop.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { api, subscribe, type Mode, type SessionInfo, type StreamStatus } from './api';
import { initialState, reduce } from './transcript';

/** What to send next from the queue: one /command alone, or every message up to the next command, joined (as the CLI does). */
export function nextQueued(queue: string[]): [string, string[]] {
  if (queue[0].startsWith('/')) return [queue[0], queue.slice(1)];
  const n = queue.findIndex((m) => m.startsWith('/'));
  const take = n === -1 ? queue.length : n;
  return [queue.slice(0, take).join('\n\n'), queue.slice(take)];
}

export function useSession() {
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [state, dispatchRaw] = useReducer(reduce, initialState);
  const [queue, setQueue] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [skew, setSkew] = useState(0); // server clock minus ours, for live timers
  const lastStop = useRef(0);

  const dispatch = useCallback((e: Parameters<typeof reduce>[1]) => {
    if (e.at) setSkew(e.at - Date.now());
    if (e.type === 'turn_start' || e.type === 'turn_error') setSending(false);
    dispatchRaw(e);
  }, []);

  const open = useCallback(async (opts: Parameters<typeof api.createSession>[0] = {}) => {
    const s = await api.createSession(opts);
    setInfo(s);
    return s;
  }, []);

  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    open().then((s) => { if (!cancelled) stop = subscribe(s.id, dispatch, setStatus); })
      .catch((e: unknown) => setFatal(e instanceof Error ? e.message : String(e)));
    return () => { cancelled = true; stop(); };
  }, [open, dispatch]);

  const send = useCallback(async (text: string): Promise<boolean> => {
    if (!info) return false;
    setSendError(null);
    setSending(true);
    try { await api.prompt(info.id, text); return true; }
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

  const enqueue = useCallback((text: string) => setQueue((q) => [...q, text]), []);
  const unqueue = useCallback((i: number) => {
    const taken = queue[i];
    setQueue((q) => q.filter((_, j) => j !== i));
    return taken;
  }, [queue]);

  return { info, fatal, status, state, queue, sending, sendError, skew, send, stop, enqueue, unqueue, setMode, refinePlan };
}
