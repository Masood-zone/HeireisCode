import { beforeEach, describe, expect, it } from 'vitest';
import { forgetSession, lastSessionFor, rememberSession } from './lastSession';

describe('lastSession', () => {
  beforeEach(() => { localStorage.clear(); });

  it('remembers the open session per folder and forgets it again', () => {
    expect(lastSessionFor('/a')).toBeNull();
    rememberSession('/a', 's1');
    expect(lastSessionFor('/a')).toBe('s1');
    expect(lastSessionFor('/b')).toBeNull(); // other folders are unaffected
    rememberSession('/a', 's2');
    expect(lastSessionFor('/a')).toBe('s2');
    forgetSession('/a');
    expect(lastSessionFor('/a')).toBeNull();
  });

  it('treats a missing folder as its own key', () => {
    rememberSession(null, 's9');
    expect(lastSessionFor(null)).toBe('s9');
    expect(lastSessionFor('')).toBe('s9');
  });
});
