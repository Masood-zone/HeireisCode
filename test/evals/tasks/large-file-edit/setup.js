// Generates a long file (~3,000 lines) so the model has to read it in parts or search it.
import fs from 'node:fs';
const parts = ['// Generated handlers.'];
for (let i = 0; i < 1500; i++) {
  const factor = 2;
  parts.push(`export function handler_${i}(x) {\n  return x * ${i === 1377 ? 2 : factor}; // handler ${i}\n}`);
}
fs.writeFileSync('handlers.js', parts.join('\n') + '\n');
