// Interactive terminal renderer: turns agent events (see agent.js) into the spinner,
// streamed markdown, grey thinking text and tool lines.
import { Spinner, MarkdownStream, ThinkingStream, toolHeader, toolResult, c, line } from './ui.js';
import { describeCall } from './tools.js';

const VERBS = { write_file: 'Writing', append_file: 'Writing', edit_file: 'Editing', run_command: 'Preparing command' };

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

  const emit = (e) => {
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
        line(c.grey(`  ⎿  ${e.reason}${e.seconds ? `, retrying in ${e.seconds}s…` : ''}`));
        spinner.start('Waiting');
        break;
      case 'notice': {
        const wasSpinning = spinner.active;
        spinner.stop();
        const paint = e.level === 'error' ? c.red : e.level === 'warn' ? c.light : c.grey;
        line(paint(`  ⎿  ${e.text}`));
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
