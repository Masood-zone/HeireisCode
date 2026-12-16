import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const expected = `import { test } from 'node:test';`;
if (!fs.readFileSync(path.join(dir, 'stats.test.js'), 'utf8').startsWith(expected)) { console.log('test file was changed'); process.exit(1); }
execFileSync(process.execPath, ['--test', 'stats.test.js'], { cwd: dir, stdio: 'inherit' });
