import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const files = ['main.js', 'src/users.js', 'src/greet.js'];
for (const f of files) {
  const t = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/\bgetUser\b/.test(t)) { console.log(`getUser still in ${f}`); process.exit(1); }
}
if (!/export function fetchUser\b/.test(fs.readFileSync(path.join(dir, 'src/users.js'), 'utf8'))) { console.log('fetchUser not defined'); process.exit(1); }
const out = execFileSync(process.execPath, ['main.js'], { cwd: dir, encoding: 'utf8' });
if (out.trim().replace(/\r\n/g, '\n') !== 'Hello, Ada!\nLinus') { console.log('wrong output: ' + out); process.exit(1); }
