// A short, stable picture of the project for the system prompt: git branch, the top of the folder
// tree, the package manager and the test command. It saves the model its first few exploring
// calls. Only things that rarely change go in (no git status), so the provider's prompt cache stays
// valid; it is rebuilt when the session starts or its context is reloaded.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['node_modules', '.git', '.pnpm-store', 'dist', 'build', '.next', '.venv', 'venv', '__pycache__', 'target', '.turbo', 'coverage']);
const MAX_ENTRIES = 60;

const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

/** The checked-out git branch, read from .git/HEAD (no git process). */
export function gitBranch(cwd) {
  let dir = cwd;
  for (let i = 0; i < 6; i++) {
    let head = readText(path.join(dir, '.git', 'HEAD'));
    if (head == null) {
      // A worktree or submodule: .git is a file pointing at the real git folder.
      const pointer = /^gitdir:\s*(.+)$/m.exec(readText(path.join(dir, '.git')) ?? '')?.[1];
      if (pointer) head = readText(path.join(path.resolve(dir, pointer.trim()), 'HEAD'));
    }
    if (head != null) return /^ref:\s*refs\/heads\/(.+)$/m.exec(head)?.[1]?.trim() ?? `detached at ${head.trim().slice(0, 8)}`;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

/** Top of the folder tree, two levels deep, at most MAX_ENTRIES lines. */
export function topTree(cwd) {
  const rows = [];
  let more = false;
  const list = (dir) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true })
        .filter((e) => !SKIP.has(e.name) && !(e.name.startsWith('.') && e.isDirectory() && e.name !== '.github'))
        .sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name));
    } catch { return []; }
  };
  for (const e of list(cwd)) {
    if (rows.length >= MAX_ENTRIES) { more = true; break; }
    rows.push(e.isDirectory() ? `${e.name}/` : e.name);
    if (!e.isDirectory()) continue;
    const kids = list(path.join(cwd, e.name));
    for (const k of kids.slice(0, 12)) {
      if (rows.length >= MAX_ENTRIES) { more = true; break; }
      rows.push(`  ${k.name}${k.isDirectory() ? '/' : ''}`);
    }
    if (kids.length > 12) rows.push(`  … ${kids.length - 12} more`);
  }
  if (more) rows.push('…');
  return rows;
}

/** Package manager and test/build commands, from lockfiles and package.json scripts. */
export function toolchain(cwd) {
  const has = (f) => fs.existsSync(path.join(cwd, f));
  const out = [];
  const pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : has('package-lock.json') ? 'npm' : has('package.json') ? 'npm' : null;
  if (pm) {
    out.push(`Package manager: ${pm}`);
    try {
      const scripts = JSON.parse(readText(path.join(cwd, 'package.json')) ?? '{}').scripts ?? {};
      const run = (n) => (pm === 'npm' && n !== 'test' ? `npm run ${n}` : `${pm} ${n}`);
      const named = ['test', 'build', 'lint', 'typecheck', 'dev'].filter((n) => scripts[n]).map(run);
      if (named.length) out.push(`Scripts: ${named.join(', ')}`);
    } catch { /* unreadable package.json */ }
  }
  if (has('pyproject.toml') || has('requirements.txt')) out.push(`Python project${has('pyproject.toml') ? ' (pyproject.toml)' : ''}`);
  if (has('Cargo.toml')) out.push('Rust project (cargo)');
  if (has('go.mod')) out.push('Go module');
  return out;
}

/** The snapshot as a Markdown block for the system prompt ('' when disabled or empty). */
export function projectSnapshot(cwd, settings = {}) {
  if (settings.projectSnapshot === false) return '';
  const branch = gitBranch(cwd);
  const tree = topTree(cwd);
  const tc = toolchain(cwd);
  if (!tree.length && !branch) return '';
  return '\n\n# Project snapshot\n(As of the start of the session; it may have changed since. Look before relying on details.)\n' +
    (branch ? `Git branch: ${branch}\n` : '') +
    (tc.length ? tc.join('\n') + '\n' : '') +
    (tree.length ? `Top-level layout:\n${tree.join('\n')}` : '');
}
