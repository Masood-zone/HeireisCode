// Edit a user message (screen 21): the card takes the message's place in the conversation.
// Sending it rewinds the conversation to this point, puts the files back, and continues with
// the edited text. Enter sends, Shift+Enter adds a line, Esc cancels.
import { useEffect, useRef, useState } from 'react';

export function MessageEdit({ text, busy = false, onCancel, onSend }: {
  text: string; busy?: boolean; onCancel: () => void; onSend: (text: string) => void;
}) {
  const [value, setValue] = useState(text);
  const box = useRef<HTMLTextAreaElement>(null);

  const grow = () => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    grow();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => { const t = value.trim(); if (t && !busy) onSend(t); };

  return (
    <div className="rounded-card border border-border bg-surface p-4 shadow-composer focus-within:ring-2 focus-within:ring-gold">
      <p className="mb-2 text-[11px] font-medium tracking-wider text-gold-text uppercase">Editing message</p>
      <label htmlFor="message-edit" className="sr-only">Edit prompt</label>
      <textarea
        id="message-edit" ref={box} rows={2} value={value} disabled={busy}
        onChange={(e) => { setValue(e.target.value); grow(); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); return; }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
        }}
        className="block max-h-60 w-full resize-none bg-transparent text-[15px] leading-[1.55] outline-none disabled:cursor-not-allowed"
      />
      <div className="mt-3 flex flex-col justify-between gap-3 border-t border-border pt-3 sm:flex-row sm:items-center">
        <p className="text-[13px] text-muted">Sending an edit will rewind the conversation to this point and continue from here.</p>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <button type="button" onClick={onCancel}
            className="rounded-control border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium hover:bg-sidebar">
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={busy || !value.trim()}
            className="rounded-control bg-primary px-4 py-1.5 text-[13px] font-medium text-on-primary hover:opacity-95 disabled:opacity-40">
            Send edit
          </button>
        </div>
      </div>
    </div>
  );
}
