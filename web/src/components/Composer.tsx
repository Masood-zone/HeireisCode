// The composer (screens 02, 03, 20a): Enter sends, Shift+Enter adds a line. While a reply runs,
// Enter queues the message instead; queued messages are sent when the reply finishes, and
// Backspace in an empty composer takes the last one back.
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Clock, Pencil, Square, X } from 'lucide-react';
import type { Mode } from '../api';

export const MODE_STYLE: Record<Mode, { label: string; dot: string }> = {
  auto: { label: 'Auto', dot: 'bg-success' },
  manual: { label: 'Manual', dot: 'bg-gold' },
  plan: { label: 'Plan', dot: 'bg-plan' },
  ultracode: { label: 'UltraCode', dot: 'bg-danger' },
};

export interface ComposerProps {
  running: boolean;
  busy: boolean;
  queue: string[];
  mode: Mode | null;
  model: string | null;
  disabled?: string | null;
  onSend: (text: string) => Promise<boolean> | boolean;
  onQueue: (text: string) => void;
  onUnqueue: (index: number) => string | undefined;
  onStop: () => void;
}

export function Composer({ running, busy, queue, mode, model, disabled, onSend, onQueue, onUnqueue, onStop }: ComposerProps) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);

  // Grow with the text, up to a limit.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  const submit = async () => {
    const t = text.trim();
    if (!t || disabled) return;
    if (running) { onQueue(t); setText(''); return; }
    if (busy) return;
    if (await onSend(t)) setText('');
  };

  const takeBack = (i: number) => {
    const t = onUnqueue(i);
    if (t !== undefined) { setText(t); box.current?.focus(); }
  };

  return (
    <div className="rounded-composer border border-border bg-surface shadow-composer">
      {queue.length > 0 && (
        <div className="border-b border-border px-3 pt-3 pb-2">
          <ul className="space-y-1.5" aria-label="Queued messages">
            {queue.map((q, i) => (
              <li key={i} className="flex items-center gap-3 rounded-control border border-border bg-sidebar px-3 py-2 text-[14px]">
                <Clock size={15} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate">{q}</span>
                <span className="hidden shrink-0 text-[12px] text-muted sm:inline">Queued · sent when this reply finishes</span>
                <button type="button" aria-label="Edit queued message" onClick={() => takeBack(i)} className="rounded-control p-1 text-muted hover:bg-surface hover:text-text"><Pencil size={14} /></button>
                <button type="button" aria-label="Remove queued message" onClick={() => onUnqueue(i)} className="rounded-control p-1 text-muted hover:bg-surface hover:text-text"><X size={14} /></button>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 px-1 text-[12px] text-faint">Backspace in an empty message box takes the last one back</p>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="px-4 pt-3.5 pb-3">
        <label htmlFor="prompt" className="sr-only">Message</label>
        <textarea
          id="prompt" ref={box} rows={2} value={text} disabled={!!disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); return; }
            if (e.key === 'Backspace' && !text && queue.length) { e.preventDefault(); takeBack(queue.length - 1); }
          }}
          placeholder={disabled ?? (running ? 'Ask a follow-up while HeireisCode works…' : 'Ask HeireisCode anything…')}
          className="block max-h-60 w-full resize-none bg-transparent text-[15px] leading-[1.55] outline-none placeholder:text-faint disabled:cursor-not-allowed"
        />
        <div className="mt-3 flex items-center gap-2">
          {mode && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-sidebar px-3 py-1 text-[13px] font-medium" title="Permission mode">
              <span className={`h-2 w-2 rounded-full ${MODE_STYLE[mode].dot}`} />{MODE_STYLE[mode].label}
            </span>
          )}
          {model && <span className="max-w-[260px] truncate rounded-full border border-border bg-sidebar px-3 py-1 font-mono text-[12px] text-muted" title="Model">{model}</span>}
          <span className="ml-auto" />
          {running && (
            <button type="button" onClick={onStop} aria-label="Stop (Esc)" title="Stop (Esc)"
              className="flex h-9 w-9 items-center justify-center rounded-control border border-text text-text hover:bg-sidebar">
              <Square size={13} fill="currentColor" />
            </button>
          )}
          {running
            ? (
              <button type="submit" disabled={!text.trim()}
                className="inline-flex h-9 items-center gap-2 rounded-control bg-primary px-4 text-[14px] font-medium text-on-primary disabled:opacity-40">
                Queue{queue.length > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[11px] text-text">{queue.length}</span>}
              </button>
            )
            : (
              <button type="submit" disabled={!text.trim() || busy || !!disabled} aria-label="Send (Enter)" title="Send (Enter)"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-35">
                <ArrowUp size={18} />
              </button>
            )}
        </div>
      </form>
    </div>
  );
}
