// Attachment chips over the message box (07, 14, 19): files, skills, pasted text, and uploaded files
// of any kind (documents, spreadsheets, slides, archives, audio, video, images) with their progress.
import { CircleAlert, ClipboardList, File, FileArchive, FileAudio, FileSpreadsheet, FileText, FileVideo, Folder, Loader2, Presentation, Sparkles, X } from 'lucide-react';
import { fmtSize, type Chip } from '../attach';

type Upload = Extract<Chip, { kind: 'upload' }>;

const KIND_ICON: Record<string, typeof File> = {
  pdf: FileText, docx: FileText, text: FileText, xlsx: FileSpreadsheet, pptx: Presentation,
  zip: FileArchive, audio: FileAudio, video: FileVideo, binary: File,
};
const KIND_NAME: Record<string, string> = {
  pdf: 'PDF', docx: 'Word document', xlsx: 'Spreadsheet', pptx: 'Slides', zip: 'Archive', audio: 'Audio', video: 'Video', binary: 'File', text: 'Text', image: 'Image',
};

/** The second line of an upload chip: progress, what the server found, or the error. */
export function uploadDetail(c: Upload): string {
  if (c.status === 'error') return c.error ?? 'Upload failed';
  if (c.status === 'uploading') return `Uploading ${Math.round(c.progress * 100)}% of ${fmtSize(c.size)}`;
  return c.info ?? fmtSize(c.size);
}

export function ChipRow({ chips, onRemove }: { chips: Chip[]; onRemove: (id: number) => void }) {
  let n = 0; // numbers for pasted text, as in the CLI ("Pasted text #1")
  return (
    <ul className="mb-2.5 flex flex-wrap gap-2" aria-label="Attachments">
      {chips.map((c) => {
        if (c.kind === 'upload') return <UploadChip key={c.id} chip={c} onRemove={() => onRemove(c.id)} />;
        const num = c.kind === 'paste' ? ++n : 0;
        const label = c.kind === 'file' ? `@${c.path}` : c.kind === 'skill' ? `/${c.name}` : `Pasted text #${num} · ${c.lines} lines`;
        const tone = c.kind === 'skill' ? 'border-gold/40 bg-gold-tint text-gold-text' : 'border-border bg-sidebar text-text';
        return (
          <li key={c.id} className={`flex max-w-full items-center gap-2 rounded-control border py-1 pr-1.5 pl-2 text-[13px] ${tone}`} title={c.kind === 'paste' ? c.text.slice(0, 400) : undefined}>
            {c.kind === 'skill' ? <Sparkles size={14} />
              : c.kind === 'paste' ? <ClipboardList size={14} className="text-muted" />
              : c.dir ? <Folder size={14} className="text-muted" /> : <FileText size={14} className="text-muted" />}
            <span className={`truncate ${c.kind === 'file' || c.kind === 'skill' ? 'font-mono' : ''}`}>{label}</span>
            <button type="button" aria-label={`Remove ${label}`} onClick={() => onRemove(c.id)} className="rounded-[4px] p-0.5 text-muted hover:bg-surface hover:text-text"><X size={13} /></button>
          </li>
        );
      })}
    </ul>
  );
}

function UploadChip({ chip: c, onRemove }: { chip: Upload; onRemove: () => void }) {
  const Icon = KIND_ICON[c.fileKind] ?? File;
  const failed = c.status === 'error';
  const detail = uploadDetail(c);
  return (
    <li className={`relative flex max-w-[280px] items-center gap-2.5 overflow-hidden rounded-control border py-1.5 pr-1.5 pl-2 text-[13px] ${failed ? 'border-danger/30 bg-danger-tint' : 'border-border bg-sidebar'}`}
      title={c.note ?? undefined}>
      {c.url ? <img src={c.url} alt="" className="h-8 w-8 shrink-0 rounded-[4px] border border-border object-cover" />
        : <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border ${failed ? 'border-danger/30 text-danger' : 'border-border bg-surface text-muted'}`}>
            {failed ? <CircleAlert size={16} /> : <Icon size={16} />}
          </span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-text">{c.name}</span>
        <span className={`flex items-center gap-1 truncate text-[12px] ${failed ? 'text-danger' : 'text-muted'}`} role={failed ? 'alert' : undefined}>
          {c.status === 'uploading' && <Loader2 size={11} className="shrink-0 animate-spin" />}
          <span className="truncate">{c.status === 'ready' && !c.info ? `${KIND_NAME[c.fileKind] ?? 'File'} · ${detail}` : detail}</span>
        </span>
      </span>
      <button type="button" aria-label={`Remove ${c.name}`} onClick={onRemove} className="shrink-0 rounded-[4px] p-0.5 text-muted hover:bg-surface hover:text-text"><X size={13} /></button>
      {c.status === 'uploading' && (
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-border" aria-hidden>
          <span className="block h-full bg-gold transition-[width]" style={{ width: `${Math.max(2, c.progress * 100)}%` }} />
        </span>
      )}
    </li>
  );
}
