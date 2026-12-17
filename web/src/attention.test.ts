import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { notifyEnabled, setNotify, tabTitle, useAttention } from './attention';

describe('tab title', () => {
  it('names the session and shows working and waiting', () => {
    expect(tabTitle({ title: null, running: false, waiting: null })).toBe('HeireisCode');
    expect(tabTitle({ title: 'New session', running: true, waiting: null })).toBe('● HeireisCode');
    expect(tabTitle({ title: 'Rate limits', running: true, waiting: null })).toBe('● Rate limits · HeireisCode');
    expect(tabTitle({ title: 'Rate limits', running: true, waiting: 'approval' })).toBe('Needs approval · Rate limits · HeireisCode');
    expect(tabTitle({ title: 'Rate limits', running: true, waiting: 'plan' })).toBe('Plan ready · Rate limits · HeireisCode');
  });
});

describe('notifications', () => {
  const shown: { title: string; body?: string }[] = [];
  class FakeNotification {
    static permission: NotificationPermission = 'default';
    static requestPermission = vi.fn(async () => { FakeNotification.permission = 'granted'; return 'granted' as NotificationPermission; });
    onclick: (() => void) | null = null;
    constructor(title: string, opts?: NotificationOptions) { shown.push({ title, body: opts?.body }); }
    close() {}
  }
  beforeEach(() => {
    shown.length = 0;
    FakeNotification.permission = 'default';
    localStorage.clear();
    vi.stubGlobal('Notification', FakeNotification);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('are off until turned on, which asks the browser; a refusal keeps them off', async () => {
    expect(notifyEnabled()).toBe(false);
    expect(await setNotify(true)).toBe(true);
    expect(FakeNotification.requestPermission).toHaveBeenCalled();
    expect(notifyEnabled()).toBe(true);
    expect(await setNotify(false)).toBe(false);
    expect(notifyEnabled()).toBe(false);
    FakeNotification.permission = 'denied';
    expect(await setNotify(true)).toBe(false);
  });

  it('fire when a reply ends or an approval waits, only while you are away', async () => {
    await setNotify(true);
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const { rerender } = renderHook((p: Parameters<typeof useAttention>[0]) => useAttention(p),
      { initialProps: { title: 'Rate limits', running: true, waiting: null } as Parameters<typeof useAttention>[0] });
    expect(document.title).toBe('● Rate limits · HeireisCode');
    rerender({ title: 'Rate limits', running: true, waiting: 'approval', waitingText: 'Run npm test' });
    expect(shown.at(-1)).toEqual({ title: 'HeireisCode needs your approval', body: 'Run npm test' });
    rerender({ title: 'Rate limits', running: true, waiting: null });
    rerender({ title: 'Rate limits', running: false, waiting: null });
    expect(shown.at(-1)).toEqual({ title: 'HeireisCode finished', body: 'Rate limits' });
    expect(shown.length).toBe(2);
    hasFocus.mockReturnValue(true); // looking at the tab: no notification
    rerender({ title: 'Rate limits', running: true, waiting: null });
    rerender({ title: 'Rate limits', running: false, waiting: null });
    expect(shown.length).toBe(2);
  });
});
