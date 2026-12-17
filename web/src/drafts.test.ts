// Per-session composer drafts (screen 27).
import { beforeEach, describe, expect, it } from 'vitest';
import { clearDraft, draftSessions, loadDraft, saveDraft } from './drafts';

describe('drafts', () => {
  beforeEach(() => localStorage.clear());

  it('saves, loads and clears a session draft', () => {
    saveDraft('s1', 'can you also add a retry wrapper?');
    expect(loadDraft('s1')).toMatchObject({ text: 'can you also add a retry wrapper?' });
    clearDraft('s1');
    expect(loadDraft('s1')).toBeNull();
  });

  it('empty or blank text removes the draft', () => {
    saveDraft('s1', 'x');
    saveDraft('s1', '   ');
    expect(loadDraft('s1')).toBeNull();
  });

  it('lists every session that has a draft', () => {
    saveDraft('s1', 'one');
    saveDraft('s2', 'two');
    expect(Object.keys(draftSessions()).sort()).toEqual(['s1', 's2']);
    expect(draftSessions().s2.text).toBe('two');
  });
});
