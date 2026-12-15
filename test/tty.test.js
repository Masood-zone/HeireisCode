// Drives the interactive pieces (footer, Shift+Tab, "/" suggestions, arrow-key menus) through a fake
// terminal: keys go in as the escape sequences a real terminal sends, and the test reads what was drawn.
// The fake terminal takes over stdout, which the test runner also uses, so the scenarios run in a
// child process (this same file with HCHAT_TTY_DRIVER=1) that reports "ok <name>" or "fail <name>: why".
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import readline from 'node:readline/promises'; // the same Interface cli.js uses
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DRIVER = process.env.HCHAT_TTY_DRIVER === '1';
const scenarios = [];
const test = (name, fn) => scenarios.push({ name, fn });

if (!DRIVER) {
  nodeTest('interactive terminal scenarios (fake TTY)', () => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, HCHAT_TTY_DRIVER: '1' }, encoding: 'utf8', timeout: 30_000 });
    const report = (r.stdout || '').trim().split('\n').filter((l) => /^(ok|fail) /.test(l));
    assert.ok(report.length >= 3, `driver produced no report:\n${r.stdout}\n${r.stderr}`);
    const failed = report.filter((l) => l.startsWith('fail '));
    assert.deepEqual(failed, [], failed.join('\n'));
  });
}

process.env.NO_COLOR = '1';
if (DRIVER) {
  process.stdout.isTTY = true; // suggest.js only draws on a terminal
  process.stdout.columns = 100;
}

const { attachSuggestions } = await import('../src/suggest.js');
const { createSelect } = await import('../src/select.js');
const { statusLine } = await import('../src/ui.js');
const { nextMode } = await import('../src/permissions.js');

const KEYS = { up: '\x1b[A', down: '\x1b[B', enter: '\r', shiftTab: '\x1b[Z', tab: '\t', ctrlC: '\x03' };
const tick = () => new Promise((r) => setTimeout(r, 20));

/** A readline on a fake TTY, with suggestions attached, and everything drawn collected in `screen.text`. */
function terminal() {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const screen = { text: '' };
  const output = new Writable({ write(chunk, _enc, cb) { screen.text += chunk; cb(); } });
  Object.assign(output, { isTTY: true, columns: 100, rows: 30 });
  const realWrite = process.stdout.write;
  process.stdout.write = (s) => { screen.text += s; return true; };
  const rl = readline.createInterface({ input, output, terminal: true });
  const state = { mode: 'auto', atPrompt: false };
  const ui = attachSuggestions(rl, {
    getItems: () => [{ name: 'plan', args: '[task|off]', desc: 'plan mode' }, { name: 'help', desc: 'all commands' }, { name: 'mode', desc: 'permission mode' }],
    isActive: () => state.atPrompt,
    onShiftTab: () => { state.mode = nextMode(state.mode); },
    footer: () => ['─'.repeat(100), statusLine(state.mode, '1k/1M context')],
  });
  const press = async (...keys) => { for (const k of keys) { input.write(KEYS[k] ?? k); await tick(); } };
  const close = () => { rl.close(); process.stdout.write = realWrite; };
  return { rl, ui, state, screen, press, close };
}

test('tty: the footer shows under the prompt and Shift+Tab cycles the mode in it', async () => {
  const t = terminal();
  try {
    t.state.atPrompt = true;
    const answer = t.rl.question('❯ ');
    t.ui.refresh();
    assert.match(t.screen.text, /⏵⏵ auto mode on \(shift\+tab to cycle\)/);
    assert.match(t.screen.text, /1k\/1M context/);
    t.screen.text = '';
    await t.press('shiftTab');
    assert.equal(t.state.mode, 'manual');
    assert.match(t.screen.text, /manual approval on/);
    await t.press('shiftTab');
    assert.equal(t.state.mode, 'plan');
    assert.match(t.screen.text, /⏸ plan mode on/);
    await t.press('shiftTab');
    assert.equal(t.state.mode, 'auto');
    await t.press('h', 'i');
    assert.match(t.screen.text, /auto mode on/); // still there while typing
    await t.press('enter');
    assert.equal(await answer, 'hi');
  } finally { t.close(); }
});

test('tty: typing "/" opens suggestions; Enter runs the highlighted command', async () => {
  const t = terminal();
  try {
    t.state.atPrompt = true;
    const answer = t.rl.question('❯ ');
    t.ui.refresh();
    t.screen.text = '';
    await t.press('/', 'p', 'l');
    assert.match(t.screen.text, /❯ \/plan/);
    assert.match(t.screen.text, /Enter run/);
    await t.press('enter');
    // /plan takes an optional argument, so Enter runs it straight away.
    assert.equal(await answer, '/plan');
  } finally { t.close(); }
});

test('tty: arrow-key menu picks with ↓ + Enter or a number, and keeps keys out of the input line', async () => {
  const t = terminal();
  const select = createSelect({ capture: t.ui.capture, onInterrupt: () => {} });
  try {
    let p = select({ question: 'Would you like to proceed?', options: ['Yes, and auto-accept edits', 'Yes, and manually approve edits', 'No, keep planning'], escHint: 2 });
    assert.match(t.screen.text, /❯ 1\. Yes, and auto-accept edits/);
    await t.press('down');
    assert.match(t.screen.text, /❯ 2\. Yes, and manually approve edits/);
    await t.press('enter');
    assert.equal(await p, 1);

    p = select({ options: ['a', 'b', 'c'] });
    await t.press('3');
    assert.equal(await p, 2);

    p = select({ options: ['a', 'b'] });
    await t.press('up', 'up', 'up', 'enter'); // wraps around
    assert.equal(await p, 1);

    let stopped = 0;
    const s2 = createSelect({ capture: t.ui.capture, onInterrupt: () => { stopped++; } });
    p = s2({ options: ['a', 'b'] });
    await t.press('ctrlC');
    assert.equal(await p, -1);
    assert.equal(stopped, 1);

    assert.equal(t.rl.line, ''); // nothing typed into a menu reached readline
  } finally { t.close(); }
});

if (DRIVER) {
  const realWrite = process.stdout.write.bind(process.stdout);
  const results = [];
  for (const { name, fn } of scenarios) {
    try { await fn(); results.push(`ok ${name}`); } catch (e) { results.push(`fail ${name}: ${String(e.message).split('\n')[0]}`); }
  }
  process.stdout.write = realWrite;
  realWrite('\n' + results.join('\n') + '\n');
  process.exit(0);
}
