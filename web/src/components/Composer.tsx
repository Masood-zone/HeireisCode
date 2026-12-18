// The composer (02, 03, 06, 07, 14, 19, 20a). Enter sends, Shift+Enter adds a line, Shift+Tab
// switches mode. "/" at the start lists commands and skills; "/" later names a skill in place;
// "@" attaches project files and folders. Long pastes, pasted or dropped images and files become
// chips. While a reply runs, Enter queues the message; Backspace in an empty box takes the last
// queued one back. v2: ↑ recalls earlier messages (22), the box keeps a per-session draft (27),
// and Preview renders the markdown being written (28).
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { ArrowUp, AtSign, Clock, Eye, History, Paperclip, Pencil, Square, X } from 'lucide-react';
import { api, uploadFile, type Attachments, type CommandInfo, type FileSuggestion, type Mode } from '../api';
import { buildMessage, fmtSize, MAX_UPLOAD, rank, shouldChipPaste, triggerAt, uploadChip, type Chip, type Trigger } from '../attach';
import { clearDraft, loadDraft, saveDraft, type Draft } from '../drafts';
import { ModePill, nextMode } from './ModePill';
import { ChipRow } from './Chips';
import { Markdown } from './Markdown';
import { Popover, type PopoverItem } from './Popover';
import { shortAgo } from './Sidebar';

/** Commands the web app handles itself; the server adds /init, custom commands and skills. */
export const BUILTIN_COMMANDS: CommandInfo[] = [
  { name: 'model', description: 'Pick or set the model', kind: 'builtin', scope: null },
  { name: 'mode', description: 'Permission mode: auto, manual, plan or UltraCode', kind: 'builtin', scope: null },
  { name: 'new', description: 'Start a new session', kind: 'builtin', scope: null },
  { name: 'btw', description: 'Ask a side question without stopping HieriesCode', kind: 'builtin', scope: null },
  { name: 'rewind', description: 'Put files back to before an earlier message', kind: 'builtin', scope: null },
  { name: 'undo', description: "Undo the last reply's file changes", kind: 'builtin', scope: null },
  { name: 'compact', description: 'Summarise older messages to free up context', kind: 'builtin', scope: null },
];

export interface ComposerHandle { addFiles: (files: FileList | File[]) => void; setText: (t: string) => void; focus: () => void; quote: (text: string) => void }

export interface ComposerProps {
  running: boolean;
  busy: boolean;
  queue: string[];
  mode: Mode | null;
  model: string | null;
  sessionId?: string | null;
  disabled?: string | null;
  placeholder?: string;
  big?: boolean;
  /** The session's user messages, newest first: ↑ in an empty box recalls them (screen 22). */
  history?: string[];
  onModeChange?: (mode: Mode) => void;
  onOpenModel?: () => void;
  onNewSession?: () => void;
  /** /btw question */
  onBtw?: (question: string) => void;
  /** /rewind, /undo, or Esc twice in an empty box. */
  onRewind?: (pick: 'newest' | 'oldest' | 'undo') => void;
  onCompact?: () => void;
  onSend: (text: string, attachments: Attachments) => Promise<boolean> | boolean;
  onQueue: (text: string) => void;
  onUnqueue: (index: number) => string | undefined;
  onStop: () => void;
  ref?: Ref<ComposerHandle>;
}

export function Composer(props: ComposerProps) {
  const { running, busy, queue, mode, model, sessionId, disabled, placeholder, big, history = [], onModeChange, onOpenModel, onNewSession, onBtw, onRewind, onCompact, onSend, onQueue, onUnqueue, onStop, ref } = props;
  const [text, setText] = useState('');
  const [chips, setChips] = useState<Chip[]>([]);
  const [cursor, setCursor] = useState(0);
  const [commands, setCommands] = useState<CommandInfo[]>(BUILTIN_COMMANDS);
  const [files, setFiles] = useState<FileSuggestion[]>([]);
  const [sel, setSel] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Bumped when the uploads a send was waiting for have finished: send again with their ids.
  const [sendAfterUpload, setSendAfterUpload] = useState(0);
  const waitingForUploads = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const lastEsc = useRef(0);
  const [recall, setRecall] = useState<number | null>(null); // history recall (22): position in history, newest first
  const [preview, setPreview] = useState(false); // the composer's markdown preview (28)
  const [restored, setRestored] = useState<Draft | null>(null); // the draft restored for this session (27)
  const lastSaved = useRef<string | null>(null);

  const addChip = useCallback((c: Chip) => setChips((cs) => [...cs, c]), []);
  // Uploads in flight, by chip id: sending waits for them, removing a chip cancels its upload.
  const inflight = useRef(new Map<number, { done: Promise<unknown>; abort: () => void }>());
  const patchChip = (id: number, patch: Partial<Extract<Chip, { kind: 'upload' }>>) =>
    setChips((cs) => cs.map((c) => (c.id === id && c.kind === 'upload' ? { ...c, ...patch } : c)));
  const addFiles = useCallback((list: FileList | File[]) => {
    setNotice(null);
    for (const f of Array.from(list)) {
      if (f.size > MAX_UPLOAD) { setNotice(`${f.name} is ${fmtSize(f.size)}; files can be up to ${fmtSize(MAX_UPLOAD)}.`); continue; }
      const chip = uploadChip(f, nextId.current++);
      addChip(chip);
      const up = uploadFile(f, (p) => patchChip(chip.id, { progress: p }));
      const done = up.done.then(
        (r) => patchChip(chip.id, { status: 'ready', progress: 1, uploadId: r.id, fileKind: r.kind, info: r.info, note: r.note }),
        (e) => patchChip(chip.id, { status: 'error', error: e instanceof Error ? e.message : String(e) }),
      ).finally(() => inflight.current.delete(chip.id));
      inflight.current.set(chip.id, { done, abort: up.abort });
    }
  }, [addChip]);
  /** Take a chip away: cancel its upload, or forget the uploaded file on the server. */
  const removeChip = (id: number) => setChips((cs) => cs.filter((c) => {
    if (c.id !== id) return true;
    if (c.kind === 'upload') {
      inflight.current.get(id)?.abort();
      if (c.uploadId) void api.deleteUpload(c.uploadId).catch(() => {});
      if (c.url) URL.revokeObjectURL(c.url);
    }
    return false;
  }));
  useImperativeHandle(ref, () => ({
    addFiles,
    setText: (t) => { setText(t); setCursor(t.length); box.current?.focus(); setTimeout(() => box.current?.setSelectionRange(t.length, t.length)); },
    focus: () => box.current?.focus(),
    /** Quote selected prose (screen 25): append it as markdown blockquote lines. */
    quote: (t: string) => {
      const q = t.split('\n').map((l) => `> ${l}`).join('\n');
      setText((cur) => (cur ? `${cur}\n\n${q}` : q));
      setTimeout(() => {
        const el = box.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
        setCursor(el.value.length);
      });
    },
  }), [addFiles]);

  useEffect(() => {
    api.commands(sessionId ?? undefined).then((r) => setCommands([...BUILTIN_COMMANDS, ...r.commands.filter((c) => !BUILTIN_COMMANDS.some((b) => b.name === c.name))])).catch(() => {});
  }, [sessionId]);

  // Drafts (27): bring back what was left in this session's box, and keep what is typed from then on.
  useEffect(() => {
    if (!sessionId) return;
    const d = loadDraft(sessionId);
    if (d) { setText(d.text); setCursor(d.text.length); setRestored(d); lastSaved.current = d.text; }
  }, [sessionId]);
  useEffect(() => {
    if (!sessionId || text === lastSaved.current) return;
    const t = setTimeout(() => { saveDraft(sessionId, text); lastSaved.current = text; }, 400);
    return () => clearTimeout(t);
  }, [text, sessionId]);

  /** History recall (22): put one of the session's earlier messages back in the box. */
  const recallTo = (i: number) => {
    const at = Math.min(Math.max(i, 0), history.length - 1);
    const t = history[at];
    if (t === undefined) return;
    setText(t); setCursor(t.length); setRecall(at);
    setTimeout(() => { box.current?.focus(); box.current?.setSelectionRange(t.length, t.length); });
  };

  // Grow with the text, up to a limit.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  const trig: Trigger | null = disabled ? null : triggerAt(text, cursor);
  const trigKey = trig ? `${trig.kind}:${trig.start}` : null;
  const shown = trig && trigKey !== dismissed ? trig : null;

  useEffect(() => {
    if (shown?.kind !== 'mention') return;
    let live = true;
    const t = setTimeout(() => api.files(shown.query, sessionId ?? undefined).then((r) => { if (live) setFiles(r.files); }).catch(() => {}), 80);
    return () => { live = false; clearTimeout(t); };
  }, [shown?.kind, shown?.query, sessionId]);

  const items: PopoverItem[] = !shown ? []
    : shown.kind === 'mention'
      ? files.map((f) => ({ key: f.name, name: f.name, kind: f.dir ? 'folder' : 'file', right: f.dir ? 'folder' : f.lines !== null ? `${f.lines} lines` : '' }))
      : rank(commands.filter((c) => shown.kind === 'slash' || c.kind === 'skill' || c.kind === 'command'), shown.query)
        .map((c) => ({ key: `${c.kind}:${c.name}`, name: c.name, kind: c.kind === 'skill' ? 'skill' : 'command', description: c.description, right: c.kind === 'skill' ? scopeLabel(c.scope) : c.kind === 'command' ? 'custom' : '' }));
  const active = Math.min(sel, Math.max(0, items.length - 1));
  useEffect(() => { setSel(0); }, [trigKey, shown?.query]);

  const replaceRange = (start: number, end: number, insert: string) => {
    const next = text.slice(0, start) + insert + text.slice(end);
    setText(next);
    const at = start + insert.length;
    setCursor(at);
    setTimeout(() => { box.current?.focus(); box.current?.setSelectionRange(at, at); });
  };

  /** Act on a popover row. enter: Enter (run) rather than Tab (complete). */
  const pick = (it: PopoverItem, enter: boolean) => {
    if (!shown) return;
    if (shown.kind === 'mention') {
      const from = shown.start - 1; // the "@"
      if (it.kind === 'folder' && !enter) { replaceRange(shown.start, cursor, it.name); return; } // Tab opens the folder
      replaceRange(from, cursor, '');
      addChip({ kind: 'file', id: nextId.current++, path: it.name.replace(/\/$/, '') + (it.kind === 'folder' ? '/' : ''), dir: it.kind === 'folder', lines: null });
      return;
    }
    if (shown.kind === 'inline') { replaceRange(shown.start, cursor, `${it.name} `); return; }
    // "/" at the start.
    if (it.kind === 'skill') { replaceRange(0, cursor, ''); addChip({ kind: 'skill', id: nextId.current++, name: it.name }); return; }
    if (it.name === 'model') { setText(''); onOpenModel?.(); return; }
    if (it.name === 'new') { setText(''); onNewSession?.(); return; }
    if (it.name === 'mode') { replaceRange(0, cursor, '/mode '); return; }
    if (it.name === 'btw') { replaceRange(0, cursor, '/btw '); return; }
    if (it.name === 'rewind' || it.name === 'undo' || it.name === 'compact') {
      setText('');
      if (it.name === 'compact') onCompact?.(); else onRewind?.(it.name === 'undo' ? 'undo' : 'newest');
      return;
    }
    if (enter && it.name === 'init') { replaceRange(0, cursor, '/init'); return; }
    replaceRange(0, cursor, `/${it.name} `);
  };

  const submit = async () => {
    if (disabled) return;
    const raw = text.trim();
    // "/mode plan" and "/model" are handled here, not sent.
    const modeCmd = /^\/mode(?:\s+(\w+))?$/.exec(raw);
    if (modeCmd && !chips.length) {
      const want = modeCmd[1]?.toLowerCase();
      const m = want === 'ultra' ? 'ultracode' : want;
      if (m === 'auto' || m === 'manual' || m === 'plan') { onModeChange?.(m); setText(''); return; }
      setNotice('Choose /mode auto, manual or plan. UltraCode is in the mode menu.'); return;
    }
    if (/^\/model$/.test(raw) && !chips.length) { setText(''); onOpenModel?.(); return; }
    const btw = /^\/btw\s+([\s\S]+)$/.exec(raw);
    if (btw && !chips.length) { setText(''); onBtw?.(btw[1].trim()); return; }
    if (/^\/(rewind|undo)$/.test(raw) && !chips.length) { setText(''); onRewind?.(raw === '/undo' ? 'undo' : 'newest'); return; }
    if (/^\/compact$/.test(raw) && !chips.length) { setText(''); onCompact?.(); return; }
    if (/^\/(new|clear)$/.test(raw) && !chips.length) { setText(''); onNewSession?.(); return; }
    if (!raw && !chips.length) return;
    const uploads = chips.filter((c): c is Extract<Chip, { kind: 'upload' }> => c.kind === 'upload');
    if (running && uploads.length) { setNotice('Attached files can be sent once this reply finishes.'); return; }
    if (uploads.some((c) => c.status === 'uploading')) {
      // Send as soon as the uploads finish (the chips show their progress meanwhile).
      if (waitingForUploads.current) return;
      waitingForUploads.current = true;
      setNotice('Sending once the files finish uploading…');
      await Promise.all([...inflight.current.values()].map((u) => u.done));
      waitingForUploads.current = false;
      setNotice(null);
      setSendAfterUpload((n) => n + 1);
      return;
    }
    const failed = uploads.filter((c) => c.status === 'error');
    if (failed.length) { setNotice(`${failed.map((c) => c.name).join(', ')} didn't upload. Remove ${failed.length === 1 ? 'it' : 'them'} or attach again.`); return; }
    const msg = buildMessage(text, chips);
    if (running) { onQueue(msg.text); setText(''); setChips([]); return; }
    if (busy) return;
    if (await onSend(msg.text, msg.attachments)) {
      setText(''); setNotice(null); setRecall(null); setRestored(null); setPreview(false);
      if (sessionId) { clearDraft(sessionId); lastSaved.current = ''; }
      for (const c of uploads) if (c.url) URL.revokeObjectURL(c.url);
      setChips([]);
    }
  };

  // The uploads a send was waiting for are done: send now, with the chips as they are now.
  useEffect(() => { if (sendAfterUpload) void submit(); }, [sendAfterUpload]); // eslint-disable-line react-hooks/exhaustive-deps

  const takeBack = (i: number) => {
    const t = onUnqueue(i);
    if (t !== undefined) { setText(t); box.current?.focus(); }
  };

  const hasContent = !!text.trim() || chips.length > 0;

  return (
    <div className="relative">
      {/* History recall (22): a slim hint while an earlier message is back in the box. */}
      {recall !== null && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-1.5 text-[12px] text-muted">
          <span className="inline-flex min-w-0 items-center gap-2"><History size={14} className="shrink-0 text-gold-text" /><span className="truncate">Editing your last message · ↑ for older</span></span>
          <span className="shrink-0">Esc to clear</span>
        </div>
      )}
      {shown && items.length > 0 && (
        <Popover below={big} title={shown.kind === 'mention' ? 'Attach file or folder' : shown.kind === 'inline' ? 'Skills and commands' : 'Commands and skills'}
          items={items} active={active} onHover={setSel} onPick={(it) => pick(it, true)}
          hint={shown.kind === 'mention' ? '↑↓ to move · Tab opens a folder · Enter attaches · Esc to close'
            : shown.kind === 'inline' ? '↑↓ to move · Tab or Enter to insert · Esc to close' : '↑↓ to move · Tab to complete · Enter to run · Esc to close'} />
      )}
      <div className={`rounded-composer border bg-surface shadow-composer ${shown && items.length ? 'border-gold' : 'border-border'}`}>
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
          {chips.length > 0 && <ChipRow chips={chips} onRemove={removeChip} />}
          <label htmlFor="prompt" className="sr-only">Message</label>
          <textarea
            id="prompt" ref={box} rows={big ? 3 : 2} value={text} disabled={!!disabled}
            role="combobox" aria-expanded={!!shown && items.length > 0} aria-autocomplete="list"
            onChange={(e) => { setText(e.target.value); setCursor(e.target.selectionStart); setDismissed(null); setRecall(null); }}
            onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
            onPaste={(e) => {
              const fileList = Array.from(e.clipboardData.files);
              if (fileList.length) { e.preventDefault(); void addFiles(fileList); return; }
              const t = e.clipboardData.getData('text/plain');
              if (t && shouldChipPaste(t)) { e.preventDefault(); addChip({ kind: 'paste', id: nextId.current++, text: t, lines: t.split('\n').length }); }
            }}
            onKeyDown={(e) => {
              if (shown && items.length) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((active + 1) % items.length); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setSel((active + items.length - 1) % items.length); return; }
                if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); pick(items[active], false); return; }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); pick(items[active], true); return; }
                if (e.key === 'Escape') { e.preventDefault(); setDismissed(trigKey); return; }
              }
              // History recall (22): ↑ in an empty box brings back the last message; ↑ again (while the
              // recalled text is still untouched) steps to an older one.
              const recalled = recall !== null && text === history[recall];
              if (e.key === 'ArrowUp' && !shown && !e.shiftKey && !e.ctrlKey && !e.metaKey && history.length && (!text || recalled)) {
                e.preventDefault(); recallTo((recall ?? -1) + 1); return;
              }
              if (e.key === 'Escape' && recall !== null) { e.preventDefault(); setRecall(null); setText(''); return; }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); return; }
              // Esc twice in an empty box (no reply running) opens Rewind, as in the CLI.
              if (e.key === 'Escape' && !running && !text && !chips.length && onRewind) {
                const now = Date.now();
                if (now - lastEsc.current < 600) { e.preventDefault(); lastEsc.current = 0; onRewind('newest'); return; }
                lastEsc.current = now;
              }
              if (e.key === 'Backspace' && !text && box.current?.selectionStart === 0) {
                if (queue.length && running) { e.preventDefault(); takeBack(queue.length - 1); return; }
                if (chips.length) { e.preventDefault(); setChips((cs) => cs.slice(0, -1)); return; }
                if (queue.length) { e.preventDefault(); takeBack(queue.length - 1); return; }
              }
              if (e.key === 'Tab' && e.shiftKey && mode && onModeChange && mode !== 'ultracode') { e.preventDefault(); onModeChange(nextMode(mode)); }
            }}
            placeholder={disabled ?? placeholder ?? (running ? 'Ask a follow-up while HieriesCode works…' : 'Ask HieriesCode to build, fix or explain…')}
            className="block max-h-60 w-full resize-none bg-transparent text-[15px] leading-[1.55] outline-none placeholder:text-faint disabled:cursor-not-allowed"
          />
          {/* Markdown preview (28): the same box, rendered instead of raw while it is on. */}
          {preview && text.trim() && (
            <div aria-label="Markdown preview" className="markdown max-h-60 overflow-y-auto text-[15px] leading-[1.55]"><Markdown text={text} /></div>
          )}
          {notice && <p role="alert" className="animate-slide-up mt-1.5 text-[13px] text-danger">{notice}</p>}
          {restored && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] text-muted"><History size={13} className="text-gold-text" />Draft restored · saved {shortAgo(new Date(restored.at).toISOString())}</p>
          )}
          <div className={`mt-3 flex items-center gap-2 ${big ? 'border-t border-border pt-3' : ''}`}>
            <button type="button" aria-label="Attach project files (@)" title="Attach project files (@)" disabled={!!disabled}
              onClick={() => { const t = text && !/\s$/.test(text) ? `${text} @` : `${text}@`; setText(t); setCursor(t.length); setDismissed(null); setTimeout(() => { box.current?.focus(); box.current?.setSelectionRange(t.length, t.length); }); }}
              className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-sidebar hover:text-text disabled:opacity-40"><AtSign size={16} /></button>
            <button type="button" aria-label="Attach images or files" title="Attach images or files (or drop or paste them)" disabled={!!disabled}
              onClick={() => picker.current?.click()}
              className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-sidebar hover:text-text disabled:opacity-40"><Paperclip size={16} /></button>
            {/* Markdown preview (28): Write ⇄ Preview, for the message being composed. */}
            <button type="button" onClick={() => setPreview((v) => !v)} disabled={!text.trim()} aria-pressed={preview}
              title={preview ? 'Write (edit the markdown)' : 'Preview the markdown'}
              className="flex h-8 items-center gap-1.5 rounded-control px-2 text-muted hover:bg-sidebar hover:text-text disabled:opacity-40">
              {preview ? <Pencil size={15} /> : <Eye size={15} />}<span className="text-[13px]">{preview ? 'Write' : 'Preview'}</span>
            </button>
            <input ref={picker} type="file" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} />
            {mode && onModeChange && <ModePill mode={mode} onChange={onModeChange} />}
            {model && (
              onOpenModel
                ? <button type="button" onClick={onOpenModel} title="Model" aria-label={`Model: ${model}. Change model`} className="max-w-[260px] truncate rounded-full border border-border bg-sidebar px-3 py-1 font-mono text-[12px] text-muted hover:border-gold hover:text-text">{model}</button>
                : <span className="max-w-[260px] truncate rounded-full border border-border bg-sidebar px-3 py-1 font-mono text-[12px] text-muted" title="Model">{model}</span>
            )}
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
                <button type="submit" disabled={!hasContent || busy || !!disabled} aria-label="Send (Enter)" title="Send (Enter)"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-35">
                  <ArrowUp size={18} />
                </button>
              )}
          </div>
        </form>
      </div>
    </div>
  );
}

const scopeLabel = (scope: string | null) => (scope === 'user' ? 'your skills' : scope === 'project' ? 'project' : scope === 'bundled' || scope === 'builtin' ? 'built-in' : scope ?? '');
