// A side question (16): "/btw …" asks without stopping the reply; the answer is not added to the conversation.
import { Loader2, MessageSquare, X } from 'lucide-react';
import type { Aside } from '../transcript';
import { Markdown } from './Markdown';

export function SideQuestion({ aside, onClose }: { aside: Aside; onClose: () => void }) {
  return (
    <section aria-label="Side question" aria-live="polite"
      className="absolute right-0 bottom-full z-30 mb-3 w-[440px] max-w-full rounded-card border border-border bg-surface p-4 shadow-composer">
      <header className="mb-3 flex items-center gap-2">
        <MessageSquare size={16} />
        <h2 className="text-[14px] font-medium">Side question</h2>
        <span className="rounded-full bg-sidebar px-2 py-0.5 text-[11.5px] text-muted">not added to the conversation</span>
        <button type="button" onClick={onClose} aria-label={aside.done ? 'Close side question' : 'Stop and close side question'} className="ml-auto rounded-control p-1 text-muted hover:bg-sidebar hover:text-text"><X size={15} /></button>
      </header>
      <p className="rounded-control bg-sidebar px-3 py-2 text-[14px]">{aside.question}</p>
      <div className="mt-3 max-h-64 overflow-y-auto text-[14px] leading-[1.6]">
        {aside.text ? <Markdown text={aside.text} /> : !aside.done && <p className="flex items-center gap-2 text-muted"><Loader2 size={14} className="animate-spin text-gold" />Thinking about it…</p>}
        {aside.error && <p role="alert" className="mt-1 text-[13px] text-danger">{aside.error}</p>}
      </div>
    </section>
  );
}
