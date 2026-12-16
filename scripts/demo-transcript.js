// Prints a sample transcript with the current theme, for checking the look by eye:
//   node scripts/demo-transcript.js [theme]
import { box, pickRow, cols, setTheme, userEcho, MarkdownStream, ThinkingStream, toolHeader, toolResult, diffLines, line, c, modeColor, modeName } from '../src/ui.js';

setTheme(process.argv[2] || process.env.HEIREIS_THEME || 'dark');
line();
userEcho('Add a --json flag to the stats command and update the tests');
line();
const t = new ThinkingStream();
t.write('The stats command lives in src/stats.js.\nI should read it first, then the test.');
t.end();
toolHeader('Read', 'src/stats.js');
toolResult('Read 42 lines');
line();
toolHeader('Search', '"formatStats" in src');
toolResult('3 matches in 2 files');
line();
toolHeader('Update', 'src/stats.js');
for (const r of diffLines(18, "  return formatStats(s);", "  return opts.json ? JSON.stringify(s) : formatStats(s);", 72)) line('    ' + r);
toolResult(`Updated src/stats.js: ${c.green('+1')} ${c.red('-1')} lines`);
line();
toolHeader('Bash', 'pnpm test');
toolResult('✔ 84 tests passed');
line();
const md = new MarkdownStream();
for (const chunk of ['## Done\n\nI added **`--json`** to `h-chat stats`:\n\n', '- prints the raw numbers as JSON\n- keeps the table as the default\n1. run it\n2. pipe it\n\n```js\nconst out = opts.json\n  ? JSON.stringify(s)\n  : formatStats(s);\n```\n\nAll tests pass.']) md.write(chunk);
md.end();
line();
line('  ' + modeColor('auto')('▣') + ' ' + c.light(modeName('auto')) + c.grey(' · qwen/qwen3-coder-480b · 12.4s · ↑ 18k ↓ 1.2k tokens · 4 requests · 96 tok/s'));
line();

// A permission prompt and the menu under it.
const w = Math.min(cols() - 2, 76);
box([c.bold(c.warn('△ Edit file')), c.light('src/stats.js'), '', ...diffLines(18, '  return formatStats(s);', '  return opts.json ? JSON.stringify(s) : formatStats(s);', w - 4)], c.warn, w);
line('  Do you want to make this edit to ' + c.bold('stats.js') + '?');
['Yes', "Yes, and don't ask again for file edits this session", 'No, and tell HeireisChat what to do differently' + c.grey(' (esc)')]
  .forEach((o, i) => line('  ' + pickRow(`${i === 0 ? '1.' : c.grey(`${i + 1}.`)} ${o}`, i === 0, cols() - 4)));
line(c.grey('    ↑↓ select  enter confirm  esc cancel'));
line();
// The slash-command list under the input.
line(c.accent('┃ ') + '/th');
line();
line(pickRow(c.light('/theme') + c.grey(' [name]') + '      ' + c.grey('change the colour theme'), true));
line(pickRow(c.light('/think') + '             ' + c.grey('thinking on or off'), false));
line(c.grey('  ↑↓ select · Tab complete · Enter run · Esc close'));
line();
