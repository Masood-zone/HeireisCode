// Drives full-screen mode with made-up state and keys, and prints the screens it draws (with
// colour codes), separated by form feeds. For checking the look without a model:
//   node scripts/demo-tui.js [cols] [rows] > screens.txt
import { Transcript } from '../src/tui/vt.js';

const cols = Number(process.argv[2]) || 140, rows = Number(process.argv[3]) || 36;
Object.assign(process.stdout, { isTTY: true, columns: cols, rows });
Object.assign(process.stdin, { isTTY: true, setRawMode: () => {} });
const screen = new Transcript(cols);
screen.clip = true;
const realWrite = process.stdout.write.bind(process.stdout);
process.stdout.write = (s) => { screen.write(s); return true; };

const { setTheme, line, userEcho, toolHeader, toolResult, MarkdownStream } = await import('../src/ui.js');
setTheme(process.env.HEIREIS_THEME || 'dark');
const { createTui } = await import('../src/tui/app.js');

const state = {
  mode: 'auto', model: 'qwen/qwen3-coder-480b', provider: 'NVIDIA NIM', busy: false, contextTokens: 0, contextWindow: 262144,
  todos: [], files: [], cwd: '~\\Desktop\\Work\\HeireisCode', version: '2.2.1', note: '', tip: 'Run /init so the agent learns this project',
};
const tui = createTui({
  getState: () => state,
  getItems: () => [{ name: 'help', desc: 'all commands' }, { name: 'init', desc: 'write a memory file for this project' }, { name: 'model', args: '[name]', desc: 'switch model' }],
  getCwd: () => process.cwd(),
});
tui.start();
const tick = () => new Promise((r) => setTimeout(r, 40));
const shots = [];
const shot = async () => { await tick(); shots.push(Array.from({ length: rows }, (_, y) => screen.render(y, process.stdout.columns)).join('\n')); };
const type = async (s) => { for (const ch of s) process.stdin.emit('data', ch); await tick(); };

// 1. Home screen, with a message being typed.
await shot();
const sent = tui.readInput();
await type('Add a --json flag to the stats command');
await shot();
process.stdin.emit('data', '\r');
const text = await sent;

// 2. The session: a reply with tools, todos and changed files in the sidebar.
userEcho(text, 'auto');
line();
toolHeader('Read', 'src/stats.js'); toolResult('Read 42 lines'); line();
toolHeader('Update', 'src/stats.js'); toolResult('Updated src/stats.js: +1 -1 lines'); line();
const md = new MarkdownStream();
md.write('## Done\n\nI added **`--json`** to `h-chat stats`:\n\n- prints the raw numbers as JSON\n- keeps the table as the default\n\n```js\nconst out = opts.json ? JSON.stringify(s) : formatStats(s);\n```\n');
md.end();
Object.assign(state, {
  contextTokens: 18240, files: ['src/stats.js', 'test/stats.test.js'],
  todos: [{ content: 'Read the stats command', status: 'completed' }, { content: 'Add the --json flag', status: 'in_progress' }, { content: 'Update the tests', status: 'pending' }],
});
tui.readInput();
await type('/m');
await shot();

// 3. An approval dialog over the session.
process.stdin.emit('data', '\x1b'); await tick();
const pick = tui.select({ question: 'Do you want to make this edit to stats.js?', options: ['Yes', "Yes, and don't ask again for file edits this session", 'No, and tell HeireisChat what to do differently'], escHint: 2 });
await shot();
process.stdin.emit('data', '\r');
await pick;

// 4. A narrow window: the sidebar hides itself.
Object.assign(process.stdout, { columns: 90 });
process.stdout.emit('resize');
await shot();

tui.stop();
process.stdout.write = realWrite;
realWrite(shots.join('\n\f\n'));
process.exit(0);
