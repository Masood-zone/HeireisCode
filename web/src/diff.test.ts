import { describe, expect, it } from 'vitest';
import { lineDiff } from './diff';

describe('diff rendering data', () => {
  it('keeps unchanged lines as context with both line numbers', () => {
    const rows = lineDiff("import a;\nrouter.post('/login', h);", "import a;\nimport b;\nrouter.post('/login', limit, h);", 12);
    expect(rows).toEqual([
      { type: 'ctx', oldNo: 12, newNo: 12, text: 'import a;' },
      { type: 'del', oldNo: 13, newNo: null, text: "router.post('/login', h);" },
      { type: 'add', oldNo: null, newNo: 13, text: 'import b;' },
      { type: 'add', oldNo: null, newNo: 14, text: "router.post('/login', limit, h);" },
    ]);
  });

  it('handles pure additions and deletions', () => {
    expect(lineDiff('', 'a\nb', 1).map((r) => r.type)).toEqual(['add', 'add']);
    expect(lineDiff('a\nb', '', 5).map((r) => [r.type, r.oldNo])).toEqual([['del', 5], ['del', 6]]);
  });
});
