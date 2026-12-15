// Custom slash commands: Markdown prompt files.
//   ~/.heireischat/commands/<name>.md       your commands, in every project
//   <project>/.heireischat/commands/<name>.md  project commands (win over yours)
// Sub-folders give namespaced names: commands/git/commit.md → /git:commit
//
// Optional frontmatter:
//   ---
//   description: Review a file for bugs
//   ---
// In the body, $ARGUMENTS is everything typed after the command; $1 … $9 are single words.
// If the body has no placeholders, the arguments are appended at the end.
import fs from 'node:fs';
import path from 'node:path';
import { HOME, projectDir } from './config.js';

export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([\w-]+)\s*:\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    let value = kv[2].trim();
    // YAML block scalars ("|", ">", ">-" …) and plain values that continue on indented lines.
    const block = /^[|>][+-]?$/.test(value);
    const more = [];
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) more.push(lines[++i].trim());
    if (block) value = more.join(kv[2].trim()[0] === '|' ? '\n' : ' ');
    else if (more.length) value = [value, ...more].join(' ');
    meta[kv[1]] = value.trim().replace(/^["']|["']$/g, '');
  }
  return { meta, body: text.slice(m[0].length) };
}

function scan(dir, scope, map, prefix = '') {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) scan(full, scope, map, `${prefix}${e.name}:`);
    else if (e.isFile() && e.name.endsWith('.md')) {
      const name = (prefix + e.name.slice(0, -3)).toLowerCase();
      try {
        const { meta, body } = parseFrontmatter(fs.readFileSync(full, 'utf8'));
        map.set(name, { name, description: meta.description || body.trim().split('\n')[0].slice(0, 80), body, file: full, scope });
      } catch { /* unreadable */ }
    }
  }
}

/** Map of command name → { name, description, body, file, scope }. */
export function loadCustomCommands(cwd) {
  const map = new Map();
  scan(path.join(HOME, 'commands'), 'user', map);
  scan(path.join(projectDir(cwd), 'commands'), 'project', map);
  return map;
}

export function expandCommand(cmd, args = '') {
  const words = args.trim() ? args.trim().split(/\s+/) : [];
  let used = false;
  let text = cmd.body.replace(/\$ARGUMENTS|\$([1-9])/g, (_m, n) => { used = true; return n ? words[n - 1] ?? '' : args.trim(); });
  if (!used && args.trim()) text = text.trimEnd() + '\n\n' + args.trim();
  return text.trim();
}
