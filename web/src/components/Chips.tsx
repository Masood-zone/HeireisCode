// Attachment chips over the message box (07, 14, 19): files, skills, pasted text, images, dropped files.
import { ClipboardList, FileText, Folder, Paperclip, Sparkles, X } from 'lucide-react';
import { fmtSize, type Chip } from '../attach';

export function ChipRow({ chips, onRemove }: { chips: Chip[]; onRemove: (id: number) => void }) {
  let n = 0; // numbers for images, pasted text and dropped files, as in the CLI ("Image #1")
  return (
    <ul className="mb-2.5 flex flex-wrap gap-2" aria-label="Attachments">
      {chips.map((c) => {
        const num = c.kind === 'image' || c.kind === 'paste' || c.kind === 'dropped' ? ++n : 0;
        const label = c.kind === 'file' ? `@${c.path}` : c.kind === 'skill' ? `/${c.name}`
          : c.kind === 'image' ? `Image #${num} · ${fmtSize(c.size)}`
          : c.kind === 'paste' ? `Pasted text #${num} · ${c.lines} lines` : `File #${num} · ${c.name}`;
        const tone = c.kind === 'skill' ? 'border-gold/40 bg-gold-tint text-gold-text' : 'border-border bg-sidebar text-text';
        return (
          <li key={c.id} className={`flex max-w-full items-center gap-2 rounded-control border py-1 pr-1.5 pl-2 text-[13px] ${tone}`} title={c.kind === 'paste' ? c.text.slice(0, 400) : undefined}>
            {c.kind === 'image' ? <img src={c.url} alt="" className="h-6 w-6 rounded-[4px] border border-border object-cover" />
              : c.kind === 'skill' ? <Sparkles size={14} />
              : c.kind === 'paste' ? <ClipboardList size={14} className="text-muted" />
              : c.kind === 'dropped' ? <Paperclip size={14} className="text-muted" />
              : c.dir ? <Folder size={14} className="text-muted" /> : <FileText size={14} className="text-muted" />}
            <span className={`truncate ${c.kind === 'file' || c.kind === 'skill' ? 'font-mono' : ''}`}>{label}</span>
            <button type="button" aria-label={`Remove ${label}`} onClick={() => onRemove(c.id)} className="rounded-[4px] p-0.5 text-muted hover:bg-surface hover:text-text"><X size={13} /></button>
          </li>
        );
      })}
    </ul>
  );
}
