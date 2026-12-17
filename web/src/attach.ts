// Composer helpers that don't touch React: what the text before the cursor asks for ("/", "@",
// an inline "/skill"), turning chips into the message the server gets, and reading dropped files.
import type { Attachments } from './api';

export type Chip =
  | { kind: 'file'; id: number; path: string; dir: boolean; lines: number | null }
  | { kind: 'skill'; id: number; name: string }
  | { kind: 'paste'; id: number; text: string; lines: number }
  | { kind: 'image'; id: number; name: string; mime: string; data: string; size: number; url: string }
  | { kind: 'dropped'; id: number; name: string; text: string; size: number };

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
  const images = chips.filter((c): c is Extract<Chip, { kind: 'image' }> => c.kind === 'image').map(({ name, mime, data }) => ({ name, mime, data }));
  const dropped = chips.filter((c): c is Extract<Chip, { kind: 'dropped' }> => c.kind === 'dropped').map(({ name, text: t }) => ({ name, text: t }));
  return { text: out, attachments: { ...(images.length ? { images } : {}), ...(dropped.length ? { files: dropped } : {}) } };
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
export const MAX_IMAGE = 20 * 1024 * 1024;
export const MAX_TEXT_FILE = 2 * 1024 * 1024;

export const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A dropped, pasted or picked file as a chip, or an error to show. */
export async function fileToChip(file: File, id: number): Promise<Chip | { error: string }> {
  if (IMAGE_TYPES.includes(file.type)) {
    if (file.size > MAX_IMAGE) return { error: `${file.name} is over 20 MB.` };
    const buf = await file.arrayBuffer();
    return { kind: 'image', id, name: file.name || 'image.png', mime: file.type, data: base64(buf), size: file.size, url: URL.createObjectURL(file) };
  }
  if (file.type.startsWith('image/')) return { error: `${file.name}: only PNG, JPEG, GIF and WebP images can be sent.` };
  if (file.size > MAX_TEXT_FILE) return { error: `${file.name} is over 2 MB. Attach project files with @ instead.` };
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.subarray(0, 8000).includes(0)) return { error: `${file.name} isn't a text file, so it can't be attached.` };
  return { kind: 'dropped', id, name: file.name, text: new TextDecoder().decode(buf), size: file.size };
}
