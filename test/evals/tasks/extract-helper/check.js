import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = process.argv[2];
const expected = 'Order #7: USD 12,345.67\nOrder #8: -EUR 0.05\nTotal due: GHS 1,001.00';
const out = execFileSync(process.execPath, ['main.js'], { cwd: dir, encoding: 'utf8' }).trim().replace(/\r\n/g, '\n');
if (out !== expected) { console.log('output changed:\n' + out); process.exit(1); }
const money = path.join(dir, 'src/money.js');
if (!fs.existsSync(money)) { console.log('src/money.js missing'); process.exit(1); }
const mod = await import(pathToFileURL(money).href);
if (typeof mod.formatMoney !== 'function') { console.log('formatMoney not exported'); process.exit(1); }
for (const f of ['src/orders.js', 'src/invoices.js']) {
  const t = fs.readFileSync(path.join(dir, f), 'utf8');
  if (!/formatMoney/.test(t) || !/from ['"]\.\/money(\.js)?['"]/.test(t)) { console.log(`${f} does not use formatMoney from ./money.js`); process.exit(1); }
  if (/padStart\(2/.test(t)) { console.log(`${f} still has its own formatting code`); process.exit(1); }
}
