// h-chat update: update HeireisChat in place.
//   1. If the install folder is a git checkout: git pull --ff-only, then reinstall dependencies.
//   2. Otherwise, if the package is published on npm: npm install -g heireischat-cli@latest.
//   3. Otherwise explain how to make updates possible.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { c } from './ui.js';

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
  const view = run(`npm view ${name} version`, installDir);
  const latest = view.status === 0 ? view.stdout.trim() : null;
  if (latest) {
    if (!newer(latest, before)) { console.log(c.green(`You already have the latest version (${before}).`)); return 0; }
    console.log(`Updating ${before} → ${latest} with npm…`);
    const inst = run(`npm install -g ${name}@latest`, installDir);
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
