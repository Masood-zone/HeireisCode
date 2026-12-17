import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { api } from '../api';
import { ShortcutsDialog } from './Shortcuts';
import { RewindDialog } from './Rewind';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Opener() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>Open</button>{open && <ShortcutsDialog onClose={() => setOpen(false)} />}</>;
}

describe('dialogs', () => {
  it('the shortcut sheet takes focus, keeps Tab inside, and gives focus back on Esc', async () => {
    const user = userEvent.setup();
    render(<Opener />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const close = screen.getByRole('button', { name: 'Close' });
    expect(document.activeElement).toBe(close);
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByText('Search sessions')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('Enter on Cancel in the rewind dialog cancels instead of rewinding', async () => {
    vi.spyOn(api, 'turns').mockResolvedValue({ turns: [{ id: 1, label: 'Add the limiter', at: Date.now(), files: ['src/app.ts'], moves: [], added: 3, removed: 1, conflicts: [] }] } as never);
    const rewind = vi.spyOn(api, 'rewind').mockResolvedValue({ files: [], deleted: [], skipped: [], turns: 1 });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<RewindDialog sessionId="s1" onClose={onClose} />);
    await screen.findByText('Add the limiter');
    screen.getByRole('button', { name: 'Cancel' }).focus();
    await user.keyboard('{Enter}');
    expect(rewind).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    screen.getByRole('listbox').focus();
    await user.keyboard('{Enter}');
    expect(rewind).toHaveBeenCalledWith('s1', 1, false);
  });
});
