// Composer helpers that don't touch React: what the text before the cursor asks for ("/", "@",
// an inline "/skill"), turning chips into the message the server gets, and reading dropped files.
import type { Attachments } from './api';

export type Chip =
  | { kind: 'file'; id: number; path: string; dir: boolean; lines: number | null }
  | { kind: 'skill'; id: number; name: string }
  | { kind: 'paste'; id: number; text: string; lines: number }
  /**
   * A file of any kind, uploaded as soon as it is added. status: uploading (progress 0…1), ready
   * (uploadId, what the server found: fileKind and info) or error. url: a preview for images.
   */
  | {
      kind: 'upload'; id: number; name: string; size: number; mime: string; url: string | null;
      status: 'uploading' | 'ready' | 'error'; progress: number; uploadId: string | null;
      fileKind: string; info: string | null; note: string | null; error: string | null;
    };

export type Trigger =
  | { kind: 'slash'; query: string; start: number }      // "/mo" at the very start: commands and skills
  | { kind: 'mention'; query: string; start: number }    // "@src/ro": files and folders
  | { kind: 'inline'; query: string; start: number };    // "… with /fro": skills and commands, inserted in place

/** What the text up to the cursor is asking for, if anything. start: where the trigger's query begins. */
export function triggerAt(text: string, cursor: number): Trigger | null {
  const before = text.slice(0, cursor);
  const slash = /^\/([\w.:-]*)$/.exec(before);
  if (slash) return { kind: 'slash', query: slash[1], start: 1 };
  const mention = /(?:^|\s)@([^\s@]*)$/.exec(before);
  if (mention) return { kind: 'mention', query: mention[1], start: cursor - mention[1].length };
  const inline = /(?:^|\s)\/([\w.:-]*)$/.exec(before);
  if (inline && before.trim().length > inline[0].trim().length) return { kind: 'inline', query: inline[1], start: cursor - inline[1].length };
  return null;
}

/** Rank names for a query: prefix matches first, then substring matches; '' keeps everything. */
export function rank<T extends { name: string }>(items: T[], query: string): T[] {
  const q = query.toLowerCase();
  if (!q) return items;
  const starts = items.filter((i) => i.name.toLowerCase().startsWith(q));
  const has = items.filter((i) => !i.name.toLowerCase().startsWith(q) && i.name.toLowerCase().includes(q));
  return [...starts, ...has];
}

/** Long pastes become a chip instead of filling the box. */
export const PASTE_CHIP_LINES = 8;
export const PASTE_CHIP_CHARS = 800;
export const shouldChipPaste = (t: string) => t.split('\n').length >= PASTE_CHIP_LINES || t.length >= PASTE_CHIP_CHARS;

/**
 * The text and attachments to send. A skill chip goes first as "/skill" (the server expands it);
 * more skills are named in the text, which the model loads with use_skill; file chips become
 * @path mentions the server attaches; pasted text follows the message.
 */
export function buildMessage(text: string, chips: Chip[]): { text: string; attachments: Attachments } {
  const skills = chips.filter((c): c is Extract<Chip, { kind: 'skill' }> => c.kind === 'skill');
  const files = chips.filter((c): c is Extract<Chip, { kind: 'file' }> => c.kind === 'file');
  const pastes = chips.filter((c): c is Extract<Chip, { kind: 'paste' }> => c.kind === 'paste');
  let out = text.trim();
  if (skills.length > 1) out = `${out} ${skills.slice(1).map((s) => `/${s.name}`).join(' ')}`.trim();
  if (files.length) out = `${out}${out ? '\n\n' : ''}${files.map((f) => `@${f.path}`).join(' ')}`;
  if (pastes.length) out = `${out}${out ? '\n\n' : ''}${pastes.map((p) => p.text).join('\n\n')}`;
  if (skills.length) out = `/${skills[0].name}${out ? ` ${out}` : ''}`;
  const uploads = chips.filter((c): c is Extract<Chip, { kind: 'upload' }> => c.kind === 'upload' && c.status === 'ready' && !!c.uploadId).map((c) => c.uploadId as string);
  return { text: out, attachments: uploads.length ? { uploads } : {} };
}

/** What a file probably is, from its name and type, until the server says (for the chip's icon). */
export function guessKind(name: string, mime: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (IMAGE_TYPES.includes(mime)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx' || ext === 'doc') return 'docx';
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return ext === 'csv' ? 'text' : 'xlsx';
  if (ext === 'pptx' || ext === 'ppt') return 'pptx';
  if (['zip', 'tar', 'gz', 'tgz', '7z', 'rar'].includes(ext)) return 'zip';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('text/') || ['md', 'json', 'ts', 'tsx', 'js', 'py', 'txt', 'yaml', 'yml', 'html', 'css', 'svg'].includes(ext)) return 'text';
  return 'binary';
}

/** A new upload chip for a file (the upload itself is started by the composer). */
export function uploadChip(file: File, id: number): Extract<Chip, { kind: 'upload' }> {
  const kind = guessKind(file.name, file.type);
  return {
    kind: 'upload', id, name: file.name || 'file', size: file.size, mime: file.type, url: kind === 'image' ? URL.createObjectURL(file) : null,
    status: 'uploading', progress: 0, uploadId: null, fileKind: kind, info: null, note: null, error: null,
  };
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/** Biggest file the server takes by default (its maxUploadBytes setting can change that). */
export const MAX_UPLOAD = 8 * 1024 ** 3; // 8 GB

export const fmtSize = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
