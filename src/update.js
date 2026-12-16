// h-chat update: update HeireisChat in place.
//   1. If the install folder is a git checkout: git pull --ff-only, then reinstall dependencies.
//   2. Otherwise, if the package is published on npm: npm install -g <package name>@latest.
//   3. Otherwise explain how to make updates possible.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { c } from './ui.js';

// npm commands run from the home folder: in the install folder npm would apply the package's own
// devEngines (pnpm only) and refuse to run.
const NPM_CWD = os.homedir();
const run = (cmd, cwd) => spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', windowsHide: true });
const pkg = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return {}; } };
const version = (dir) => pkg(dir).version ?? '?';
const newer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

export function selfUpdate(installDir) {
  const before = version(installDir);
  console.log(`HeireisChat CLI ${before}`);
  console.log(c.grey(`Installed in ${installDir}\n`));

  if (fs.existsSync(path.join(installDir, '.git'))) {
    console.log('Checking for updates with git…');
    const dirty = run('git status --porcelain --untracked-files=no', installDir).stdout.trim();
    if (dirty) {
      console.log(c.red('You have uncommitted changes in the install folder. Commit or stash them, then run "h-chat update" again.'));
      return 1;
    }
    const pull = run('git pull --ff-only', installDir);
    process.stdout.write(pull.stdout);
    if (pull.status !== 0) { console.log(c.red(pull.stderr.trim() || 'git pull failed.')); return 1; }
    if (/Already up to date/i.test(pull.stdout)) { console.log(c.green('You already have the latest version.')); return 0; }
    const pm = fs.existsSync(path.join(installDir, 'pnpm-lock.yaml')) ? 'pnpm install' : 'npm install';
    console.log(`Installing dependencies (${pm})…`);
    const inst = run(pm, installDir);
    if (inst.status !== 0) { console.log(c.red(inst.stderr.trim() || `${pm} failed.`)); return 1; }
    console.log(c.green(`Updated ${before} → ${version(installDir)}.`));
    return 0;
  }

  const name = pkg(installDir).name || 'heireischat-cli';
  const view = run(`npm view ${name} version`, NPM_CWD);
  const latest = view.status === 0 ? view.stdout.trim() : null;
  if (latest) {
    if (!newer(latest, before)) { console.log(c.green(`You already have the latest version (${before}).`)); return 0; }
    console.log(`Updating ${before} → ${latest} with npm…`);
    const inst = run(`npm install -g ${name}@latest`, NPM_CWD);
    process.stdout.write(inst.stdout);
    if (inst.status !== 0) { console.log(c.red(inst.stderr.trim() || 'npm install failed.')); return 1; }
    console.log(c.green(`Updated to ${latest}.`));
    return 0;
  }

  console.log(c.light('Self-update needs one of these:'));
  console.log('  • Keep the install folder in git (git init, then push it to a remote such as GitHub). "h-chat update" will then pull new commits.');
  console.log('  • Or publish the package to npm (name from package.json); "h-chat update" will then install the newest version.');
  return 1;
}

// ── Update notices in the interactive UI ────────────────────────────────────
/** The commit the install folder is on, read straight from .git (no process spawn). Null if not a git checkout. */
export function installedRevision(installDir) {
  try {
    const git = path.join(installDir, '.git');
    const head = fs.readFileSync(path.join(git, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref: ')) return head;
    const ref = head.slice(5);
    try { return fs.readFileSync(path.join(git, ref), 'utf8').trim(); } catch { /* packed */ }
    const packed = fs.readFileSync(path.join(git, 'packed-refs'), 'utf8');
    return packed.split('\n').find((l) => l.endsWith(' ' + ref))?.split(' ')[0] ?? null;
  } catch { return null; }
}

/** What is installed right now: version and commit. Compare two of these to see if it changed. */
export function installedState(installDir) {
  return { version: version(installDir), revision: installedRevision(installDir) };
}

/** True when HeireisChat on disk is no longer what this process started from ("restart to update"). */
export function changedSince(installDir, start) {
  const now = installedState(installDir);
  return now.version !== start.version || (start.revision != null && now.revision !== start.revision);
}

const runAsync = (cmd, cwd, ms) => new Promise((resolve) => {
  const child = spawn(cmd, { cwd, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let outText = '';
  const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } resolve(null); }, ms);
  child.stdout.on('data', (d) => { outText += d; });
  child.on('error', () => { clearTimeout(timer); resolve(null); });
  child.on('close', (code) => { clearTimeout(timer); resolve(code === 0 ? outText.trim() : null); });
});

/**
 * Look for a newer version in the background, at most every 12 hours (the answer is cached in cacheFile).
 * Resolves to true when an update is available, false when not, null when it could not tell.
 * Never throws; network or git failures just give null.
 */
export async function checkForUpdate(installDir, cacheFile, { maxAgeMs = 12 * 3600_000 } = {}) {
  const start = installedState(installDir);
  try {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (Date.now() - cached.at < maxAgeMs && cached.version === start.version && cached.revision === start.revision) return cached.available;
  } catch { /* no cache yet */ }
  let available = null;
  if (fs.existsSync(path.join(installDir, '.git'))) {
    if ((await runAsync('git fetch --quiet', installDir, 15_000)) !== null) {
      const behind = await runAsync('git rev-list --count HEAD..@{u}', installDir, 5_000);
      if (behind !== null) available = Number(behind) > 0;
    }
  } else {
    const latest = await runAsync(`npm view ${pkg(installDir).name || 'heireischat-cli'} version`, NPM_CWD, 15_000);
    if (latest) available = newer(latest, start.version);
  }
  if (available !== null) {
    try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify({ at: Date.now(), ...start, available })); } catch { /* cache is optional */ }
  }
  return available;
}
