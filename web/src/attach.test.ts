import { describe, expect, it } from 'vitest';
import { buildMessage, guessKind, rank, shouldChipPaste, triggerAt, type Chip } from './attach';

describe('composer triggers', () => {
  it('"/" at the start, "@" anywhere, "/" later in the text', () => {
    expect(triggerAt('/mo', 3)).toEqual({ kind: 'slash', query: 'mo', start: 1 });
    expect(triggerAt('fix the bug in @src/ro', 22)).toEqual({ kind: 'mention', query: 'src/ro', start: 16 });
    expect(triggerAt('build a pricing page with /fro', 30)).toEqual({ kind: 'inline', query: 'fro', start: 27 });
    expect(triggerAt('/mode plan', 10)).toBeNull(); // past the command name
    expect(triggerAt('mail me at a@b', 14)).toBeNull(); // not after a space
    expect(triggerAt('path/to/file', 12)).toBeNull();
    expect(triggerAt('fix @a.ts then more', 9)).toEqual({ kind: 'mention', query: 'a.ts', start: 5 });
  });

  it('ranks prefix matches before substring matches', () => {
    expect(rank([{ name: 'memory' }, { name: 'model' }, { name: 'automode' }], 'mo').map((x) => x.name)).toEqual(['model', 'memory', 'automode']);
  });

  it('turns long pastes into chips', () => {
    expect(shouldChipPaste('one line')).toBe(false);
    expect(shouldChipPaste(Array(8).fill('x').join('\n'))).toBe(true);
    expect(shouldChipPaste('x'.repeat(800))).toBe(true);
  });
});

describe('building the message', () => {
  const chips: Chip[] = [
    { kind: 'skill', id: 1, name: 'web-app-scaffold' },
    { kind: 'file', id: 2, path: 'src/routes/auth.ts', dir: false, lines: 142 },
    { kind: 'skill', id: 3, name: 'frontend-design' },
    { kind: 'paste', id: 4, text: 'stack\ntrace', lines: 2 },
    { kind: 'upload', id: 5, name: 'shot.png', mime: 'image/png', size: 3, url: 'blob:x', status: 'ready', progress: 1, uploadId: 'u1', fileKind: 'image', info: null, note: null, error: null },
    { kind: 'upload', id: 6, name: 'spec.pdf', mime: 'application/pdf', size: 3, url: null, status: 'ready', progress: 1, uploadId: 'u2', fileKind: 'pdf', info: '2 pages', note: null, error: null },
    { kind: 'upload', id: 7, name: 'big.mov', mime: 'video/quicktime', size: 3, url: null, status: 'error', progress: 0.3, uploadId: null, fileKind: 'video', info: null, note: null, error: 'too big' },
  ];
  it('puts the first skill first, names the rest, mentions files and adds pasted text', () => {
    const m = buildMessage('build a pricing page', chips);
    expect(m.text).toBe('/web-app-scaffold build a pricing page /frontend-design\n\n@src/routes/auth.ts\n\nstack\ntrace');
    expect(m.attachments).toEqual({ uploads: ['u1', 'u2'] }); // a failed upload is not sent
  });
  it('plain text stays plain', () => {
    expect(buildMessage('  hello ', [])).toEqual({ text: 'hello', attachments: {} });
  });
});

describe('upload chips', () => {
  it('guess what a file is from its name and type until the server says', () => {
    expect(guessKind('a.pdf', 'application/pdf')).toBe('pdf');
    expect(guessKind('Q3.xlsx', '')).toBe('xlsx');
    expect(guessKind('deck.pptx', '')).toBe('pptx');
    expect(guessKind('site.zip', 'application/zip')).toBe('zip');
    expect(guessKind('call.m4a', 'audio/mp4')).toBe('audio');
    expect(guessKind('demo.mov', 'video/quicktime')).toBe('video');
    expect(guessKind('shot.png', 'image/png')).toBe('image');
    expect(guessKind('notes.md', 'text/markdown')).toBe('text');
    expect(guessKind('model.bin', '')).toBe('binary');
  });
});
