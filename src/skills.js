// Skills: folders of instructions (plus optional scripts, templates, references) the model
// loads when a task calls for them. Each skill is <dir>/<skill-name>/SKILL.md with frontmatter:
//   ---
//   name: frontend-design
//   description: When and why to use this skill (the model sees only this until it loads it).
//   ---
// Searched in this order (first one wins when names clash):
//   <project>/.hierieschat/skills   project skills
//   ~/.hierieschat/skills           your skills
//   <install>/skills                skills bundled with HieriesChat
//   <project>/.claude/skills, ~/.claude/skills   Claude-style skills, for compatibility
//                                   (turn off with "skills": { "readClaudeDirs": false })
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, projectDir } from './config.js';
import { parseFrontmatter } from './commands.js';

const INSTALL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BUNDLED_SKILLS = path.join(INSTALL_DIR, 'skills');

export function skillDirs(cwd, settings = {}) {
  const dirs = [
    { dir: path.join(projectDir(cwd), 'skills'), scope: 'project' },
    { dir: path.join(HOME, 'skills'), scope: 'user' },
    { dir: BUNDLED_SKILLS, scope: 'bundled' },
  ];
  if (settings.skills?.readClaudeDirs !== false) {
    dirs.push({ dir: path.join(cwd, '.claude', 'skills'), scope: '.claude (project)' });
    dirs.push({ dir: path.join(os.homedir(), '.claude', 'skills'), scope: '.claude (user)' });
  }
  for (const extra of settings.skills?.paths ?? []) dirs.push({ dir: path.resolve(cwd, extra), scope: 'extra' });
  return dirs;
}

/** Map of skill name → { name, description, dir, file, scope }. */
export function loadSkills(cwd, settings = {}) {
  const map = new Map();
  const disabled = new Set((settings.skills?.disabled ?? []).map((s) => s.toLowerCase()));
  for (const { dir, scope } of skillDirs(cwd, settings)) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const file = path.join(dir, e.name, 'SKILL.md');
      let text;
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
      const { meta } = parseFrontmatter(text);
      const name = (meta.name || e.name).toLowerCase().trim();
      if (map.has(name) || disabled.has(name)) continue;
      map.set(name, { name, description: meta.description || '(no description)', dir: path.join(dir, e.name), file, scope });
    }
  }
  return map;
}

/** Only your own skills and project skills can be edited or deleted from the web app. */
export function isEditableScope(scope) {
  return scope === 'user' || scope === 'project';
}

/** Write <dir>/<name>/SKILL.md with frontmatter (name, description) and the markdown body. */
export function writeSkillFile(dir, name, description, body) {
  const folder = path.join(dir, name);
  fs.mkdirSync(folder, { recursive: true });
  const desc = String(description ?? '').replace(/\r?\n+/g, ' ').trim();
  const text = `---\nname: ${name}\ndescription: ${desc}\n---\n\n${String(body ?? '').replace(/^\n+/, '')}\n`;
  const file = path.join(folder, 'SKILL.md');
  fs.writeFileSync(file, text);
  return { name, description: desc || '(no description)', dir: folder, file, scope: null };
}

export function skillsPrompt(skills) {
  if (!skills.size) return '';
  // Keep each line short: with dozens of skills the full descriptions would crowd small context windows.
  const short = (d) => { const t = String(d).replace(/\s+/g, ' ').trim(); return t.length > 250 ? t.slice(0, 247).trimEnd() + '…' : t; };
  const list = [...skills.values()].map((s) => `- ${s.name}: ${short(s.description)}`).join('\n');
  return `\n\n# Skills
Skills are expert playbooks for specific kinds of work. Before starting a task, check whether one of these matches it. If one does, call use_skill with its name FIRST and follow its instructions. A skill may point to more files in its folder: read them with read_file using the absolute paths it gives.
When the user names skills in their message as /skill-name (e.g. "fix the header /senior-frontend"), call use_skill for each one named before you start. A task can use several skills: load every one that applies, not just the first.
${list}`;
}

/** Every file in a skill folder (relative paths), for the model to know what's there. */
export function skillFiles(skill) {
  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= 100) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (r !== 'SKILL.md') out.push(r);
    }
  };
  walk(skill.dir, '');
  return out;
}

/** Text returned to the model by use_skill. */
export function renderSkill(skill, args = '') {
  const { body } = parseFrontmatter(fs.readFileSync(skill.file, 'utf8'));
  const files = skillFiles(skill);
  return `<skill name="${skill.name}" folder="${skill.dir}">\n${body.trim()}\n</skill>` +
    (files.length ? `\n\nFiles in this skill's folder (read them with read_file using the folder path above when SKILL.md says to):\n${files.map((f) => '- ' + f).join('\n')}` : '') +
    (args ? `\n\nTask from the user: ${args}` : '');
}

export const SKILL_TEMPLATE = (name) => `---
name: ${name}
description: Describe WHEN to use this skill, e.g. "Use when building or restyling web pages". The model decides from this line alone.
---

# ${name}

## When to use
- …

## Steps
1. …
2. …

## Checklist before finishing
- [ ] …
`;
