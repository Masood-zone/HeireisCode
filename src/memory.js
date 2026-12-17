// Project memory: HIERIES.md files whose contents are added to the system prompt.
//   ~/.hierieschat/HIERIES.md   your notes for every project
//   <project>/HIERIES.md         shared project notes (commit it)
//   <project>/HIERIES.local.md   personal project notes (don't commit)
// If a project has no HIERIES.md, its AGENTS.md or CLAUDE.md is read instead.
import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './config.js';

export const MEMORY_FILE = 'HIERIES.md';
const MAX_CHARS = 40_000;

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

/** [{ file, scope, content }] for every memory file that exists. */
export function loadMemory(cwd) {
  const out = [];
  const add = (file, scope) => {
    const content = read(file);
    if (content?.trim()) out.push({ file, scope, content: content.length > MAX_CHARS ? content.slice(0, MAX_CHARS) + '\n…(truncated)' : content });
  };
  add(path.join(HOME, MEMORY_FILE), 'user');
  const project = path.join(cwd, MEMORY_FILE);
  if (fs.existsSync(project)) add(project, 'project');
  else for (const alt of ['AGENTS.md', 'CLAUDE.md']) { const f = path.join(cwd, alt); if (fs.existsSync(f)) { add(f, 'project'); break; } }
  add(path.join(cwd, 'HIERIES.local.md'), 'local');
  return out;
}

export function memoryPrompt(files) {
  if (!files.length) return '';
  return '\n\n# Project memory\nInstructions and notes the user keeps for you. Follow them.\n' +
    files.map((m) => `\n<memory file="${m.file}" scope="${m.scope}">\n${m.content.trim()}\n</memory>`).join('\n');
}

/** Append a note to the project's HIERIES.md (creating it if needed). Returns the file path. */
export function addMemory(cwd, text) {
  const file = path.join(cwd, MEMORY_FILE);
  const existing = read(file);
  const prefix = existing == null ? '# Project notes\n\n' : existing.endsWith('\n') ? '' : '\n';
  fs.appendFileSync(file, `${prefix}- ${text.trim()}\n`, 'utf8');
  return file;
}

export const INIT_PROMPT = `Please analyze this codebase and create a ${MEMORY_FILE} file in the project root. It will be given to future instances of you (HieriesChat) working in this repository.

Include:
1. The commands used to build, lint, run, and test the project, including how to run a single test.
2. High-level architecture: the big picture that needs reading several files to understand.
3. Conventions that are not obvious from one file (naming, structure, patterns to follow, things to avoid).

Rules:
- Look at the project with your tools first (package files, README, source layout, configs). Don't guess.
- If ${MEMORY_FILE} already exists, improve it instead of replacing what's still correct.
- If there are AGENTS.md, CLAUDE.md, .cursorrules or .github/copilot-instructions.md files, include their important parts.
- Don't list every file or add generic advice ("write clean code"). Keep it concise.
- Start the file with:

# ${MEMORY_FILE}

This file guides HieriesChat when working with code in this repository.`;
