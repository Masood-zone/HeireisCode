import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const answer = String(r.result ?? '');
if (!/\b8081\b/.test(answer)) { console.log('answer was: ' + answer.slice(0, 200)); process.exit(1); }
if (/\b(8000|5432)\b/.test(answer)) { console.log('answer also names a wrong port: ' + answer.slice(0, 200)); process.exit(1); }
