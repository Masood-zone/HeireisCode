import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api, ApiError, type SessionInfo, type ProviderInfo } from '../api';
import type { Item } from '../transcript';
import { SidePanel } from './SidePanel';
import { RewindDialog } from './Rewind';
import { SettingsPage } from './Settings';
import { RetryBanner } from './States';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const info: SessionInfo = {
  id: 's1', cwd: '/p', cwdShort: '~/p', folder: 'p', branch: 'main', title: 't', empty: false, busy: null,
  model: 'nvidia:moonshotai/kimi-k3.1-pro', mode: 'auto', running: false, provider: { id: 'nvidia', name: 'NVIDIA NIM', available: true },
  pending: [], todos: [], effort: 'medium', effortLevels: ['low', 'medium', 'high'], thinking: true, autoThinking: true,
  usage: { contextTokens: 59_000, contextWindow: 256_000, contextWindowKnown: true, compactAt: 0.8, autoCompact: true, requests: 23, inTokens: 184_000, outTokens: 12_400,
    cachedTokens: 112_000, retries: 1, fallbacks: 0, turns: 3, ttftMs: 900, tokensPerSec: 74, requestsLastMinute: 7, rpm: 40 },
};
const edit: Item = { kind: 'tool', key: 't', id: 't', name: 'edit_file', input: {}, summary: 'ok', isError: false, content: null, startAt: 0, endAt: 1,
  display: { kind: 'edit', path: 'src/routes/auth.ts', added: 8, removed: 2, hunks: [{ startLine: 3, old: 'old', new: 'new' }] } };
const props = { onTab: vi.fn(), onClose: vi.fn(), overlay: false, info, items: [edit], todos: [{ content: 'Add limiter', status: 'in_progress' as const }],
  mode: 'auto' as const, running: false, busy: null, onMode: vi.fn(), onOpenModel: vi.fn(), onCompact: vi.fn(async () => {}), onRevertAll: vi.fn() };

describe('side panel', () => {
  it('Session tab: context, mode and model, tasks, changed files and usage', async () => {
    render(<SidePanel {...props} tab="session" />);
    expect(screen.getByText('59k of 256k tokens')).toBeTruthy();
    expect(screen.getByText('23%')).toBeTruthy();
    expect(screen.getByText('Older messages are summarised automatically at 80%.')).toBeTruthy();
    expect(screen.getByText('Kimi K3.1 Pro · NVIDIA NIM')).toBeTruthy();
    expect(screen.getByText('Add limiter')).toBeTruthy();
    expect(screen.getByText('src/routes/auth.ts')).toBeTruthy();
    expect(screen.getByText('(61% from cache)')).toBeTruthy();
    expect(screen.getByText('74 tok/s')).toBeTruthy();
    expect(screen.getByText('Requests this minute: 7 of 40')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Compact now' }));
    expect(props.onCompact).toHaveBeenCalled();
  });

  it('Changes tab: the diff, totals and Revert all', async () => {
    render(<SidePanel {...props} tab="changes" />);
    expect(screen.getByText('old')).toBeTruthy();
    expect(screen.getByText('new')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Revert all/ }));
    expect(props.onRevertAll).toHaveBeenCalled();
    cleanup();
    render(<SidePanel {...props} tab="changes" running />);
    expect((screen.getByRole('button', { name: /Revert all/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('rewind dialog', () => {
  it('warns about outside changes and rewinds with force only then', async () => {
    vi.spyOn(api, 'turns').mockResolvedValue({ turns: [
      { id: 2, label: 'Also return Retry-After', at: Date.now() - 120_000, files: ['src/a.ts'], moves: [], added: 12, removed: 3, conflicts: [] },
      { id: 1, label: 'Add rate limiting', at: Date.now() - 540_000, files: ['src/routes/auth.ts', 'src/app.ts'], moves: [], added: 48, removed: 7, conflicts: ['src/app.ts'] },
    ] });
    const rewind = vi.spyOn(api, 'rewind').mockResolvedValue({ files: [], deleted: [], skipped: [], turns: 1 });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<RewindDialog sessionId="s1" onClose={onClose} />);
    expect(await screen.findByText('Also return Retry-After')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rewind files' }));
    expect(rewind).toHaveBeenLastCalledWith('s1', 2, false);
    cleanup();
    render(<RewindDialog sessionId="s1" onClose={onClose} />);
    await screen.findByText('Add rate limiting');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('alert').textContent).toContain('src/app.ts');
    await user.click(screen.getByRole('button', { name: 'Overwrite and rewind' }));
    expect(rewind).toHaveBeenLastCalledWith('s1', 1, true);
  });
});

describe('settings', () => {
  const providers: ProviderInfo[] = [
    { id: 'nvidia', name: 'NVIDIA NIM', local: false, needsKey: true, site: 'https://build.nvidia.com', hasKey: true, maskedKey: 'nvapi-…7f3a', saved: true, fromEnvironment: false, search: false },
    { id: 'groq', name: 'Groq', local: false, needsKey: true, site: 'https://console.groq.com/keys', hasKey: false, maskedKey: null, saved: false, fromEnvironment: false, search: false },
    { id: 'ollama', name: 'Ollama (local)', local: true, needsKey: false, site: null, hasKey: false, maskedKey: null, saved: false, fromEnvironment: false, search: false },
    { id: 'brave', name: 'Brave Search', local: false, needsKey: true, site: 'https://brave.com/search/api', hasKey: false, maskedKey: null, saved: false, fromEnvironment: false, search: true },
  ];
  it('lists providers with masked keys; adds, refuses and removes keys', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({ model: 'nvidia:m', fallbackModel: null, mode: 'auto', autoThinking: true, thinking: true, autoCompact: true, file: '~/.heireischat/settings.json' });
    vi.spyOn(api, 'providers').mockResolvedValue({ providers });
    vi.spyOn(api, 'models').mockResolvedValue({ current: 'nvidia:m', groups: [{ id: 'nvidia', name: 'NVIDIA NIM', local: false, models: [{ spec: 'nvidia:m', id: 'm', provider: 'nvidia', context: null, vision: true, tools: true }] }] });
    const put = vi.spyOn(api, 'putKey').mockRejectedValueOnce(new ApiError(400, 'Groq refused that key (401). Check it and try again.'));
    const del = vi.spyOn(api, 'deleteKey').mockResolvedValue({ id: 'nvidia', removed: true, hasKey: false, maskedKey: null });
    const user = userEvent.setup();
    render(<SettingsPage sessionId="s1" onKeysChanged={vi.fn()} />);
    expect(await screen.findByText('nvapi-…7f3a')).toBeTruthy();
    expect(screen.getByText('No key needed')).toBeTruthy();
    expect(screen.getByText(/DuckDuckGo/)).toBeTruthy();
    const groq = screen.getByText('Groq').closest('li')!;
    await user.click(within(groq).getByRole('button', { name: 'Add key' }));
    const input = within(groq).getByLabelText('Groq API key') as HTMLInputElement;
    await user.type(input, 'gsk_bad{Enter}');
    expect(put).toHaveBeenCalledWith('groq', 'gsk_bad');
    expect(await within(groq).findByText(/Groq refused that key/)).toBeTruthy();
    expect(input.value).toBe(''); // never kept after the request
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(del).toHaveBeenCalledWith('nvidia');
  });
});

describe('retry banner', () => {
  it('says who rate limited and counts down', () => {
    render(<RetryBanner until={Date.now() + 7000} reason="429 Too Many Requests" provider="NVIDIA NIM" skew={0} />);
    expect(screen.getByRole('status').textContent).toMatch(/Rate limited by NVIDIA NIM · retrying in [67]s/);
  });
});
