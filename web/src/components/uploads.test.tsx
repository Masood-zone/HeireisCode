// Attaching files of any kind in the composer: each one uploads at once with its progress on the
// chip; Enter waits for uploads, then sends their ids; a failed upload blocks sending until removed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type Pending = { name: string; progress: (p: number) => void; resolve: (v: unknown) => void; reject: (e: Error) => void; aborted: boolean };
const pending: Pending[] = [];
const deleted: string[] = [];
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>();
  return {
    ...real,
    uploadFile: (file: File, onProgress: (p: number) => void) => {
      const p = { name: file.name, progress: onProgress, aborted: false } as Pending;
      const done = new Promise((resolve, reject) => { p.resolve = resolve; p.reject = reject; });
      pending.push(p);
      return { done, abort: () => { p.aborted = true; p.reject(new Error('Upload cancelled.')); } };
    },
    api: { ...real.api, commands: async () => ({ commands: [] }), deleteUpload: async (id: string) => { deleted.push(id); return { ok: true }; } },
  };
});
const { Composer } = await import('./Composer');

afterEach(() => { cleanup(); pending.length = 0; deleted.length = 0; });

const setup = () => {
  const onSend = vi.fn(async () => true);
  render(<Composer running={false} busy={false} queue={[]} mode="auto" model="nvidia:m" onSend={onSend} onQueue={vi.fn()} onUnqueue={vi.fn()} onStop={vi.fn()} />);
  const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
  return { onSend, picker, box: screen.getByLabelText('Message'), user: userEvent.setup() };
};

describe('attaching any file', () => {
  it('uploads with progress, waits on Enter, then sends the upload ids', async () => {
    const { onSend, picker, box, user } = setup();
    await user.upload(picker, [new File(['%PDF-'], 'report.pdf', { type: 'application/pdf' }), new File(['x'], 'call.m4a', { type: 'audio/mp4' })]);
    const chips = screen.getByRole('list', { name: 'Attachments' });
    expect(within(chips).getByText('report.pdf')).toBeTruthy();
    act(() => pending[0].progress(0.4));
    expect(within(chips).getByText(/Uploading 40% of 5 B/)).toBeTruthy();

    await user.type(box, 'summarise these{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText('Sending once the files finish uploading…')).toBeTruthy();

    await act(async () => {
      pending[0].resolve({ id: 'up1', name: 'report.pdf', size: 5, mime: 'application/pdf', kind: 'pdf', info: '3 pages · 5 B', note: null, pages: 3 });
      pending[1].resolve({ id: 'up2', name: 'call.m4a', size: 1, mime: 'audio/mp4', kind: 'audio', info: '1 B', note: null, pages: null });
    });
    expect(onSend).toHaveBeenCalledWith('summarise these', { uploads: ['up1', 'up2'] });
  });

  it('a failed upload blocks sending until removed; removing cancels or deletes uploads', async () => {
    const { onSend, picker, box, user } = setup();
    await user.upload(picker, [new File(['a'], 'big.mov', { type: 'video/quicktime' }), new File(['b'], 'notes.docx', { type: '' }), new File(['c'], 'slow.zip', { type: 'application/zip' })]);
    await act(async () => {
      pending[0].reject(new Error('big.mov is over 512.0 MB.'));
      pending[1].resolve({ id: 'up9', name: 'notes.docx', size: 1, mime: '', kind: 'docx', info: '120 words · 1 B', note: null, pages: null });
    });
    expect(screen.getByRole('alert').textContent).toMatch(/over 512/);
    // Removing the uploading zip cancels it; removing the finished document deletes it on the server.
    await user.click(screen.getByRole('button', { name: 'Remove slow.zip' }));
    expect(pending[2].aborted).toBe(true);
    await user.type(box, 'go{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText(/big\.mov didn't upload/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remove big.mov' }));
    await user.click(box);
    await user.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('go', { uploads: ['up9'] });
  });

  it('removing a finished upload forgets it on the server', async () => {
    const { picker, user } = setup();
    await user.upload(picker, new File(['x'], 'data.csv', { type: 'text/csv' }));
    await act(async () => { pending[0].resolve({ id: 'up5', name: 'data.csv', size: 1, mime: 'text/csv', kind: 'text', info: '1 lines · 1 B', note: null, pages: null }); });
    expect(screen.getByText('1 lines · 1 B')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remove data.csv' }));
    expect(deleted).toEqual(['up5']);
  });
});
