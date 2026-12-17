import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer, type ComposerProps } from './Composer';

afterEach(cleanup);

const setup = (over: Partial<ComposerProps> = {}) => {
  const props: ComposerProps = {
    running: false, busy: false, queue: [], mode: 'auto', model: 'nvidia:m',
    onSend: vi.fn(async () => true), onQueue: vi.fn(), onUnqueue: vi.fn(() => 'taken back'), onStop: vi.fn(), ...over,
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
    expect(props.onSend).toHaveBeenCalledWith('first\nsecond');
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
    expect(screen.getByText('Plan')).toBeTruthy();
    expect(screen.getByText('nvidia:m')).toBeTruthy();
  });
});
