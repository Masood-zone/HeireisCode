import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const mod = await import(pathToFileURL(path.join(process.argv[2], 'handlers.js')).href);
assert.equal(mod.handler_1377(5), 15, 'handler_1377 not fixed');
for (const i of [0, 1, 1376, 1378, 1499]) assert.equal(mod[`handler_${i}`](5), 10, `handler_${i} changed`);
assert.equal(Object.keys(mod).length, 1500, 'handlers were added or removed');
