import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiError } from '../api';
import { groupByDay, shortAgo } from './Sidebar';
import { modelLabel } from './ModelPicker';
import { FirstRun } from './FirstRun';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('sidebar', () => {
  it('groups sessions by day and shows short ages', () => {
    const now = new Date('2026-12-17T15:00:00');
    const at = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();
    const g = groupByDay([{ updated: at(2) }, { updated: at(20) }, { updated: at(100) }], now);
    expect(g.map((x) => [x.label, x.items.length])).toEqual([['Today', 1], ['Yesterday', 1], ['Earlier', 1]]);
    expect(shortAgo(at(2), now.getTime())).toBe('2h');
    expect(shortAgo(at(100), now.getTime())).toBe('4d');
  });
  it('names models readably', () => {
    expect(modelLabel('moonshotai/kimi-k3.1-pro')).toBe('Kimi K3.1 Pro');
    expect(modelLabel('qwen/qwen4-35b-a3b')).toBe('Qwen4 35B A3B');
  });
});

describe('first run', () => {
  it('a refused key says so and is cleared; a good key connects', async () => {
    vi.spyOn(api, 'providers').mockResolvedValue({ providers: [
      { id: 'nvidia', name: 'NVIDIA NIM', local: false, needsKey: true, site: 'https://build.nvidia.com', hasKey: false, maskedKey: null, saved: false, fromEnvironment: false, search: false },
      { id: 'groq', name: 'Groq', local: false, needsKey: true, site: 'https://console.groq.com/keys', hasKey: false, maskedKey: null, saved: false, fromEnvironment: false, search: false },
    ] });
    const put = vi.spyOn(api, 'putKey')
      .mockRejectedValueOnce(new ApiError(400, 'NVIDIA NIM refused that key (401). Check it and try again.'))
      .mockResolvedValueOnce({ id: 'nvidia', name: 'NVIDIA NIM', hasKey: true, maskedKey: 'nvapi-…7f3a', saved: true });
    const onConnected = vi.fn();
    const user = userEvent.setup();
    render(<FirstRun preferred="nvidia" onConnected={onConnected} />);
    expect(screen.getByText('Welcome to HeireisCode')).toBeTruthy();
    const input = screen.getByLabelText('NVIDIA NIM API key') as HTMLInputElement;
    expect(input.type).toBe('password');
    await user.type(input, 'nvapi-wrong{Enter}');
    expect(await screen.findByText('NVIDIA refused this key. Check that you copied all of it.')).toBeTruthy();
    expect(input.value).toBe('');
    await user.type(input, 'nvapi-good{Enter}');
    expect(put).toHaveBeenLastCalledWith('nvidia', 'nvapi-good');
    expect(onConnected).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Use a different provider/ }));
    await user.click(screen.getByRole('button', { name: 'Groq' }));
    expect(screen.getByRole('button', { name: 'Connect Groq' })).toBeTruthy();
  });
});
