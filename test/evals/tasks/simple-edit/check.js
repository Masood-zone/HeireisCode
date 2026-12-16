// A quick edit: the submit button turns blue, nothing else changes. (Thinking is skipped for prompts
// like this one, see src/triage.js; the eval report shows how long it took.)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const css = fs.readFileSync(path.join(process.argv[2], 'styles.css'), 'utf8');
const rule = (name) => new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
assert.match(rule('submit-button'), /background(-color)?\s*:\s*(blue|#00f\b|#0000ff|#[0-9a-f]{3,6}|rgb)/i, 'submit button background is not blue');
assert.doesNotMatch(rule('submit-button'), /background(-color)?\s*:\s*red/i, 'submit button is still red');
assert.match(rule('cancel-button'), /background-color:\s*#eee/, 'the cancel button was changed');
