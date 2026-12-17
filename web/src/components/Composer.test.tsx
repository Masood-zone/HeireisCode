import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer, type ComposerProps } from './Composer';

afterEach(cleanup);

const setup = (over: Partial<ComposerProps> = {}) => {
  const props: ComposerProps = {
    running: false, busy: false, queue: [], mode: 'auto', model: 'nvidia:m',
    onModeChange: vi.fn(), onSend: vi.fn(async () => true), onQueue: vi.fn(), onUnqueue: vi.fn(() => 'taken back'), onStop: vi.fn(), ...over,
  };
  render(<Composer {...props} />);
  return { props, box: screen.getByLabelText('Message') as HTMLTextAreaElement, user: userEvent.setup() };
};

describe('composer keyboard', () => {
  it('Enter sends and clears; Shift+Enter adds a line', async () => {
    const { props, box, user } = setup();
    await user.type(box, 'first{Shift>}{Enter}{/Shift}second');
    expect(box.value).toBe('first\nsecond');
    await user.keyboard('{Enter}');
    expect(props.onSend).toHaveBeenCalledWith('first\nsecond', {});
    expect(box.value).toBe('');
  });

  it('does not send an empty message', async () => {
    const { props, box, user } = setup();
    await user.type(box, '   {Enter}');
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('keeps the text when sending fails', async () => {
    const { box, user } = setup({ onSend: vi.fn(async () => false) });
    await user.type(box, 'hello{Enter}');
    expect(box.value).toBe('hello');
  });

  it('while a reply runs, Enter queues and Backspace in an empty box takes the last one back', async () => {
    const { props, box, user } = setup({ running: true, queue: ['earlier'] });
    await user.type(box, 'also log it{Enter}');
    expect(props.onQueue).toHaveBeenCalledWith('also log it');
    expect(props.onSend).not.toHaveBeenCalled();
    expect(box.value).toBe('');
    await user.keyboard('{Backspace}');
    expect(props.onUnqueue).toHaveBeenCalledWith(0);
    expect(box.value).toBe('taken back');
  });

  it('shows the stop button while running and the mode pill and model', async () => {
    const { props, user } = setup({ running: true, mode: 'plan' });
    await user.click(screen.getByRole('button', { name: /stop/i }));
    expect(props.onStop).toHaveBeenCalled();
    expect(screen.getByText('Plan · read-only')).toBeTruthy();
    expect(screen.getByText('nvidia:m')).toBeTruthy();
  });

  it('Shift+Tab cycles Auto → Manual → Plan but never into or out of UltraCode', async () => {
    const { props, box, user } = setup({ mode: 'plan' });
    box.focus();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(props.onModeChange).toHaveBeenCalledWith('auto');
    cleanup();
    const ultra = setup({ mode: 'ultracode' });
    ultra.box.focus();
    await ultra.user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(ultra.props.onModeChange).not.toHaveBeenCalled();
  });
});

describe('composer popovers and chips', () => {
  const commands = [
    { name: 'init', description: 'Write a HIERIES.md', kind: 'builtin' as const, scope: null },
    { name: 'frontend-design', description: 'Distinctive UI', kind: 'skill' as const, scope: 'bundled' },
    { name: 'review', description: 'Review a file', kind: 'command' as const, scope: 'project' },
  ];
  const mockApi = async () => {
    const { api } = await import('../api');
    vi.spyOn(api, 'commands').mockResolvedValue({ commands });
    vi.spyOn(api, 'files').mockResolvedValue({ files: [{ name: 'src/routes/auth.ts', dir: false, lines: 142 }, { name: 'src/routes/', dir: true, lines: null }] });
  };

  it('"/" lists built-in commands, custom commands and skills; a skill becomes a chip', async () => {
    await mockApi();
    const { props, box, user } = setup({ sessionId: 's1' });
    await user.type(box, '/');
    const list = await screen.findByRole('listbox', { name: 'Commands and skills' });
    expect(list.textContent).toContain('model');
    expect(list.textContent).toContain('review');
    await user.type(box, 'front');
    await user.keyboard('{Enter}');
    expect(screen.getByText('/frontend-design')).toBeTruthy();
    expect(box.value).toBe('');
    await user.type(box, 'build a pricing page{Enter}');
    expect(props.onSend).toHaveBeenCalledWith('/frontend-design build a pricing page', {});
  });

  it('"/model" opens the model picker and "/mode plan" switches mode without sending', async () => {
    await mockApi();
    const { props, box, user } = setup({ sessionId: 's1', onOpenModel: vi.fn() });
    await user.type(box, '/model{Escape}{Enter}');
    expect(props.onOpenModel).toHaveBeenCalled();
    await user.type(box, '/mode plan{Enter}');
    expect(props.onModeChange).toHaveBeenCalledWith('plan');
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('"@" lists project files with line counts; Enter attaches a chip; Tab opens a folder', async () => {
    await mockApi();
    const { props, box, user } = setup({ sessionId: 's1' });
    await user.type(box, 'fix the bug in @src/ro');
    const list = await screen.findByRole('listbox', { name: 'Attach file or folder' });
    expect(list.textContent).toContain('142 lines');
    await user.keyboard('{Enter}');
    expect(screen.getByText('@src/routes/auth.ts')).toBeTruthy();
    expect(box.value).toBe('fix the bug in ');
    await user.type(box, '@src/ro');
    await screen.findByRole('listbox', { name: 'Attach file or folder' });
    await user.keyboard('{ArrowDown}{Tab}');
    expect(box.value).toBe('fix the bug in @src/routes/');
    await user.clear(box);
    await user.type(box, 'go{Enter}');
    expect(props.onSend).toHaveBeenCalledWith('go\n\n@src/routes/auth.ts', {});
  });

  it('a long paste becomes a chip, and Backspace in an empty box removes the last chip', async () => {
    await mockApi();
    const { box, user } = setup({ sessionId: 's1' });
    box.focus();
    await user.paste(Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n'));
    expect(screen.getByText('Pasted text #1 · 40 lines')).toBeTruthy();
    expect(box.value).toBe('');
    await user.keyboard('{Backspace}');
    expect(screen.queryByText('Pasted text #1 · 40 lines')).toBeNull();
  });
});

describe('history recall, drafts and preview (22, 27, 28)', () => {
  it('↑ in an empty box recalls the last message, again for older; Esc clears', async () => {
    const { box, user } = setup({ history: ['also log blocked attempts', 'add rate limiting'] });
    box.focus();
    await user.keyboard('{ArrowUp}');
    expect(box.value).toBe('also log blocked attempts');
    expect(screen.getByText(/Editing your last message/)).toBeTruthy();
    await user.keyboard('{ArrowUp}');
    expect(box.value).toBe('add rate limiting');
    await user.keyboard('{Escape}');
    expect(box.value).toBe('');
    expect(screen.queryByText(/Editing your last message/)).toBeNull();
  });

  it('restores the session draft, says so, and clears it when the message is sent', async () => {
    localStorage.setItem('hieries.draft.s-draft', JSON.stringify({ text: 'can you also add a retry wrapper?', at: Date.now() - 7_200_000 }));
    try {
      const { props, box, user } = setup({ sessionId: 's-draft' });
      expect(box.value).toBe('can you also add a retry wrapper?');
      expect(screen.getByText(/Draft restored/)).toBeTruthy();
      box.focus();
      await user.keyboard('{Enter}');
      expect(props.onSend).toHaveBeenCalledWith('can you also add a retry wrapper?', {});
      expect(localStorage.getItem('hieries.draft.s-draft')).toBeNull();
    } finally {
      cleanup();
      localStorage.clear();
    }
  });

  it('Preview renders the markdown, Write goes back to the raw text', async () => {
    const { box, user } = setup();
    await user.type(box, '**bold** message');
    await user.click(screen.getByRole('button', { name: /preview/i }));
    expect(screen.getByLabelText('Markdown preview').textContent).toContain('bold');
    await user.click(screen.getByRole('button', { name: /^write/i }));
    expect(screen.queryByLabelText('Markdown preview')).toBeNull();
    expect(box.value).toBe('**bold** message');
  });
});

describe('phase 5 commands', () => {
  it('/btw asks a side question (even while a reply runs); /undo and Esc twice rewind', async () => {
    const { api } = await import('../api');
    vi.spyOn(api, 'commands').mockResolvedValue({ commands: [] });
    const onBtw = vi.fn(), onRewind = vi.fn();
    const { props, box, user } = setup({ running: true, onBtw, onRewind });
    await user.type(box, '/btw what does windowMs mean?{Escape}{Enter}');
    expect(onBtw).toHaveBeenCalledWith('what does windowMs mean?');
    expect(props.onQueue).not.toHaveBeenCalled();
    cleanup();
    const idle = setup({ onBtw, onRewind });
    await idle.user.type(idle.box, '/undo{Escape}{Enter}');
    expect(onRewind).toHaveBeenLastCalledWith('undo');
    await idle.user.keyboard('{Escape}{Escape}');
    expect(onRewind).toHaveBeenLastCalledWith('newest');
  });
});
