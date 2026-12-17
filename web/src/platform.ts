// Things a native shell does better than a browser. The web build uses the fallbacks below; the
// desktop shell will provide native versions (folder picker, open in editor) behind the same names.

export const platform = {
  kind: 'web' as 'web' | 'desktop',

  /** Copy text (a path, a command). Resolves false when the browser refuses. */
  async copy(text: string): Promise<boolean> {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  },

  /** Web has no folder picker: the user types a path instead. */
  pickFolder: null as null | (() => Promise<string | null>),

  /** Web can't open an editor: offer copy-path instead. */
  openInEditor: null as null | ((path: string, line?: number) => Promise<void>),
};
