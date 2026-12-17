// Interactive terminal renderer: turns agent events (see agent.js) into the spinner,
// streamed markdown, grey thinking text and tool lines.
import { Spinner, MarkdownStream, ThinkingStream, toolHeader, toolResult, c, line } from './ui.js';
import { describeCall } from './tools.js';

const VERBS = { write_file: 'Writing', append_file: 'Writing', edit_file: 'Editing', run_command: 'Preparing command' };
const RANK = { cavalry: 'Cavalry', infantry: 'Infantry' };
const STATE_TEXT = { queued: 'queued, waiting for a free slot', waiting_for_rate: 'waiting for the rate limit', waiting_for_approval: 'waiting for your approval' };

export function createRenderer() {
  const spinner = new Spinner();
  let md = new MarkdownStream();
  let think = new ThinkingStream();
  let printing = null; // 'think' | 'text' | 'tool'

  const endStreams = () => {
    spinner.stop();
    if (printing === 'think') think.end();
    md.end();
    md = new MarkdownStream();
    think = new ThinkingStream();
    printing = null;
  };

  // Cavalry and Infantry: one line when each starts and ends (indented under whoever sent it), a line
  // when one has to wait, and a spinner label counting who is working. Their own tool calls and text
  // are not printed: the report comes back to the main session as the tool result.
  const agents = new Map(); // id → { depth, rank, description, state }
  const working = () => {
    const n = { cavalry: 0, infantry: 0, queued: 0 };
    for (const a of agents.values()) {
      if (a.state === 'queued') n.queued++;
      else if (!['done', 'failed', 'stopped'].includes(a.state)) n[a.rank]++;
    }
    const parts = [n.cavalry && `${n.cavalry} Cavalry`, n.infantry && `${n.infantry} Infantry`].filter(Boolean);
    return parts.length || n.queued ? `${parts.join(' and ') || 'Agents'} working${n.queued ? ` · ${n.queued} queued` : ''}` : null;
  };
  const agentLine = (a, text) => {
    const wasSpinning = spinner.active;
    spinner.stop();
    line(`${'  '.repeat(a.depth + 2)}${text}`);
    const label = working();
    if (label) spinner.start(label);
    else if (wasSpinning) spinner.start();
  };
  const agentEvent = (e) => {
    if (e.type === 'agent_start') {
      const depth = e.parentId && agents.has(e.parentId) ? agents.get(e.parentId).depth + 1 : 0;
      const a = { depth, rank: e.rank, description: e.description, state: 'queued' };
      agents.set(e.id, a);
      agentLine(a, `${c.accent(e.rank === 'cavalry' ? '♞' : '⚔')} ${c.bold(RANK[e.rank] ?? e.rank)} ${e.description}` +
        c.grey(`${e.files?.length ? ` · owns ${e.files.join(', ')}` : e.rank === 'infantry' && e.access === 'read' ? ' · read-only' : ''}${e.model ? ` · ${e.model}` : ''}`));
      return true;
    }
    const a = agents.get(e.id ?? e.agent?.id);
    if (e.type === 'agent_status' && a) {
      const was = a.state;
      a.state = e.state;
      if (STATE_TEXT[e.state] && was !== e.state) agentLine(a, c.grey(`${RANK[a.rank]} ${a.description}: ${STATE_TEXT[e.state]}…`));
      else { const label = working(); if (label && !spinner.active) spinner.start(label); else if (label) spinner.setLabel(label); }
      return true;
    }
    if (e.type === 'agent_end' && a) {
      a.state = e.state;
      const changed = e.changedFiles?.length ? `, ${e.changedFiles.length} file${e.changedFiles.length === 1 ? '' : 's'} changed` : '';
      const mark = e.state === 'done' ? c.green('✓') : e.state === 'stopped' ? c.light('■') : c.red('✗');
      agentLine(a, `${mark} ${RANK[a.rank]} ${a.description}` + c.grey(` · ${e.state}${e.stats ? ` · ${e.stats.requests} requests` : ''}${changed}`));
      return true;
    }
    return !!e.agent; // anything else from inside an agent stays out of the main transcript
  };

  const emit = (e) => {
    if (e.agent || e.type.startsWith('agent_')) { agentEvent(e); return; }
    switch (e.type) {
      case 'request_start':
        md = new MarkdownStream();
        think = new ThinkingStream();
        printing = null;
        spinner.start();
        break;
      case 'thinking_delta':
        spinner.stop();
        printing = 'think';
        think.write(e.text);
        break;
      case 'text_delta':
        spinner.stop();
        if (printing === 'think') think.end();
        printing = 'text';
        md.write(e.text);
        break;
      case 'tool_delta': {
        // Big tool calls (a whole file) can take a while to stream: show progress.
        if (printing !== 'tool') {
          if (printing === 'think') think.end();
          if (printing === 'text') { md.end(); md = new MarkdownStream(); }
          printing = 'tool';
          spinner.start('Preparing');
        }
        const verb = VERBS[e.name] || 'Preparing';
        spinner.setLabel(e.path ? `${verb} ${e.path}` : verb, `${(e.chars / 1000).toFixed(1)}k chars`);
        break;
      }
      case 'reply_end':
        endStreams();
        break;
      case 'tool_use': {
        const { label, arg } = describeCall(e.name, e.input ?? {});
        toolHeader(label, arg);
        break;
      }
      case 'tool_result':
        spinner.stop();
        toolResult(e.summary, e.isError);
        line();
        break;
      case 'retry':
        spinner.stop();
        line(c.grey(`    ${e.reason}${e.seconds ? `, retrying in ${e.seconds}s…` : ''}`));
        spinner.start('Waiting');
        break;
      case 'notice': {
        const wasSpinning = spinner.active;
        spinner.stop();
        const paint = e.level === 'error' ? c.red : e.level === 'warn' ? c.light : c.grey;
        line(paint(`    ${e.text}`));
        if (wasSpinning) spinner.start();
        break;
      }
      default:
        break;
    }
  };

  return {
    emit,
    pause: () => spinner.stop(),
    resume: (label) => spinner.start(label),
    stop: endStreams,
  };
}
