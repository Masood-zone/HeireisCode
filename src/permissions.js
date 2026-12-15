// Permission modes: how much HeireisChat may do without asking.
//   auto       reads, project file edits, web access and safe commands run on their own;
//              risky or unknown commands ask first (the default)
//   manual     every action asks first, reads included (todo lists and skills never ask)
//   ultracode  nothing asks and the guards are off: any path on disk, .env files included
import path from 'node:path';

export const MODES = ['auto', 'manual', 'ultracode'];
export const DEFAULT_MODE = 'auto';

export const MODE_INFO = {
  auto: 'safe actions run on their own; risky commands ask first',
  manual: 'every action asks first, reads included',
  ultracode: 'nothing asks; any path, .env files and risky commands allowed',
};

const ALIASES = {
  auto: 'auto', default: 'auto', normal: 'auto',
  manual: 'manual', ask: 'manual', strict: 'manual',
  ultracode: 'ultracode', ultra: 'ultracode', yolo: 'ultracode', bypass: 'ultracode', bypasspermissions: 'ultracode',
};

/** "UltraCode", "ultra", "yolo" → "ultracode". Returns null for an unknown name. */
export function normalizeMode(name) {
  if (name == null || name === '') return null;
  return ALIASES[String(name).toLowerCase().replace(/[\s_-]+/g, '')] ?? null;
}

export const nextMode = (mode) => MODES[(MODES.indexOf(mode) + 1) % MODES.length];

/** Tools that read only (they never asked before modes existed). */
export const READ_TOOLS = new Set(['read_file', 'list_dir', 'search', 'web_search']);
/** Tools with no effect outside the conversation: never ask, in any mode. */
const FREE_TOOLS = new Set(['todo_write', 'use_skill']);
const WRITE_TOOLS = new Set(['write_file', 'append_file', 'edit_file', 'move_file']);

/** 'allow' or 'ask' for one tool call in the given mode. */
export function decide(mode, tool, args = {}, cwd = process.cwd()) {
  if (FREE_TOOLS.has(tool)) return 'allow';
  if (mode === 'ultracode') return 'allow';
  if (mode === 'manual') return 'ask';
  // auto: path checks in the tools already keep reads and writes inside the project.
  if (READ_TOOLS.has(tool) || WRITE_TOOLS.has(tool) || tool === 'web_fetch') return 'allow';
  if (tool === 'run_command') return classifyCommand(args.command, cwd) === 'safe' ? 'allow' : 'ask';
  return 'ask';
}

// ── Command classifier ──────────────────────────────────────────────────────
// A command is safe only if every part of it (split on && || ; | and newlines) starts with a
// known program used in a known way, and no risky pattern appears anywhere. Anything else asks.

/** Programs that are safe with any arguments (risky patterns are still checked). */
const SAFE_ANY = new Set([
  'ls', 'dir', 'cat', 'type', 'echo', 'printf', 'pwd', 'cd', 'pushd', 'popd', 'head', 'tail', 'wc', 'grep', 'rg', 'find',
  'tree', 'which', 'where', 'whoami', 'date', 'sort', 'uniq', 'diff', 'file', 'stat', 'du', 'df', 'env', 'printenv',
  'true', 'false', 'test', 'mkdir', 'touch', 'cls', 'clear', 'jq', 'less', 'more',
  'node', 'deno', 'bun', 'python', 'python3', 'py', 'pytest', 'ruby', 'php', 'java', 'javac',
  'tsc', 'tsx', 'eslint', 'prettier', 'vitest', 'jest', 'mocha', 'biome', 'ruff', 'black', 'mypy', 'flake8',
  // PowerShell
  'select-string', 'test-path', 'write-output', 'write-host', 'set-location', 'push-location', 'pop-location',
  'measure-object', 'select-object', 'where-object', 'foreach-object', 'format-table', 'format-list', 'sort-object',
  'group-object', 'out-string', 'convertfrom-json', 'convertto-json', 'resolve-path', 'split-path', 'join-path', 'new-item',
]);

/** Programs that are safe only with these sub-commands. */
const SAFE_SUB = {
  git: ['status', 'diff', 'log', 'show', 'branch', 'add', 'commit', 'fetch', 'pull', 'stash', 'rev-parse', 'remote', 'ls-files',
    'blame', 'tag', 'checkout', 'switch', 'init', 'config', 'describe', 'shortlog', 'grep', 'merge-base', 'restore'],
  npm: ['test', 't', 'run', 'run-script', 'start', 'install', 'i', 'ci', 'ls', 'list', 'outdated', 'view', 'info', 'why', 'audit', 'init', 'version', '--version', '-v'],
  pnpm: ['test', 't', 'run', 'start', 'install', 'i', 'add', 'ls', 'list', 'outdated', 'why', 'audit', 'build', 'dev', 'lint', 'exec', '--version', '-v'],
  yarn: ['test', 'run', 'start', 'install', 'add', 'list', 'outdated', 'why', 'audit', 'build', 'dev', 'lint', '--version', '-v'],
  npx: ['tsc', 'tsx', 'eslint', 'prettier', 'vitest', 'jest', 'playwright', 'ts-node', 'biome', 'next', 'vite', 'prisma', 'drizzle-kit', 'turbo'],
  go: ['build', 'test', 'vet', 'fmt', 'run', 'mod', 'version', 'env', 'list'],
  cargo: ['build', 'test', 'check', 'fmt', 'clippy', 'run', 'doc', 'tree', '--version'],
  dotnet: ['build', 'test', 'run', 'restore', '--version', '--info'],
  pip: ['list', 'show', 'freeze', '--version'],
  docker: ['ps', 'images', 'logs', 'inspect', 'version', 'info', 'build'],
};

const RISKY = [
  /\brm\s+(-\w*[rf]|--recursive|--force|--no-preserve-root)/i,
  /\bremove-item\b[^|;&]*-(recurse|force)/i, /\b(rd|rmdir)\b[^|;&]*\/s/i, /\bdel\b[^|;&]*\/[sqf]/i,
  /\bgit\s+(push|reset\s+--hard|clean|rebase|filter-branch|filter-repo|update-ref|reflog\s+expire|gc\s+--prune)/i,
  /\bgit\s+checkout\s+(--\s|\.\s*$|-f\b)/i, /\bgit\s+branch\s+(-d|-D|--delete)/i, /\bgit\s+stash\s+(drop|clear)/i,
  /\b(npm|pnpm|yarn|bun)\s+(publish|unpublish|deprecate|owner|token|login|adduser)/i, /\b(npm|pnpm|yarn|bun)\b[^|;&]*\s(-g|--global)\b/i,
  /\b(rmSync|rmdirSync|unlinkSync|rimraf|rmtree|os\.remove|os\.unlink|shutil\.move)\b/,
  /\b(curl|wget)\b[^|]*\|\s*(sudo\s+)?(sh|bash|zsh|python3?|node|pwsh|powershell)\b/i,
  /\b(iex|invoke-expression)\b/i, /\b(sudo|doas|runas)\b/i, /(^|\s)su\s/i,
  /\b(chmod|chown|chgrp|icacls|takeown|attrib)\b/i,
  /\b(stop-process|kill|killall|pkill|taskkill)\b/i, /\b(shutdown|reboot|halt|poweroff|restart-computer|stop-computer)\b/i,
  /\bformat(-volume)?\s+[a-z]:/i, /\bmkfs/i, /\bdd\s+if=/i, /\bdiskpart\b/i,
  /\breg\s+(add|delete|import)\b/i, /\b(set|new|remove)-itemproperty\b/i, /\bhk(lm|cu|cr|u):/i, /\bset-executionpolicy\b/i,
  /\bdocker\s+(rm|rmi|kill|system\s+prune|volume\s+(rm|prune)|image\s+prune|container\s+prune|network\s+rm)/i,
  /\bkubectl\s+(delete|apply|drain|scale)/i, /\b(terraform|tofu|pulumi)\s+(apply|destroy|up)\b/i, /\bhelm\s+(uninstall|delete|upgrade|install)\b/i,
  /\b(drop|truncate)\s+(table|database|schema)\b/i, /\bdelete\s+from\b/i,
  /\bfind\b[^|;&]*\s-(delete|exec|execdir|ok)\b/i, /\bxargs\b/i,
  /\$\(|`/, // command substitution hides what really runs
  /\b(ssh|scp|rsync|ftp|sftp|nc|ncat|telnet)\b/i,
  /\b(crontab|schtasks|systemctl|launchctl|sc\.exe)\b/i,
];

/** Strip quotes and the path of a program name: "C:\x\node.exe" → "node". */
const programName = (tok) => path.basename(tok.replace(/^["'&]+|["']+$/g, '')).toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, '');

/** Redirects (> file, >> file) to a place outside the project are risky. */
function redirectsOutside(cmd, cwd) {
  for (const m of cmd.matchAll(/(?:^|[^0-9&])>>?\s*["']?([^\s"'|;&<>]+)/g)) {
    const target = m[1];
    if (/^(\/dev\/null|\$null|nul|&\d)$/i.test(target)) continue;
    const full = path.resolve(cwd, target.replace(/^~(?=$|[\\/])/, process.env.HOME || process.env.USERPROFILE || '~'));
    const rel = path.relative(cwd, full);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return true;
  }
  return false;
}

/** 'safe' or 'risky'. Unknown commands count as risky so that Auto mode asks. */
export function classifyCommand(command, cwd = process.cwd()) {
  const cmd = String(command ?? '').trim();
  if (!cmd) return 'risky';
  if (RISKY.some((re) => re.test(cmd))) return 'risky';
  if (redirectsOutside(cmd, cwd)) return 'risky';
  const parts = cmd.split(/&&|\|\||[;|\n]/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const tokens = part.split(/\s+/).filter((t) => !/^\w+=/.test(t)); // skip FOO=bar prefixes
    if (tokens[0] === '&') tokens.shift(); // PowerShell call operator
    if (!tokens.length) continue;
    const prog = programName(tokens[0]);
    if (SAFE_ANY.has(prog) || /^get-/.test(prog)) continue;
    const subs = SAFE_SUB[prog];
    if (!subs) return 'risky';
    const sub = (tokens.slice(1).find((t) => !/^-/.test(t) || subs.includes(t.toLowerCase())) ?? '').toLowerCase();
    if (!subs.includes(sub)) return 'risky';
  }
  return 'safe';
}
