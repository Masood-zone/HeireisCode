<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="../assets/logo-light.svg">
    <img src="../assets/logo.svg" alt="HeireisChat" width="420">
  </picture>
</p>

# HeireisChat CLI (`h-chat`)

An AI coding agent for your terminal. Ask it something in plain language and it reads your project, edits and creates files, and runs commands, asking you before it changes anything. It uses NVIDIA NIM models (default: `qwen/qwen4-35b-a3b`, 1M-token context).

```
   \\\  █▌╭────╮▐█  ///
    \\\ █▌══════▐█ ///
        █▌╰────╯▐█
        █▌      ▐█

╭────────────────────────────────────────────╮
│ ✧ Welcome to HeireisChat CLI               │
│   model:    qwen/qwen4-35b-a3b             │
│   context:  1M tokens · up to 66k per reply│
╰────────────────────────────────────────────╯
> add a dark-mode toggle to index.html
⏺ Read(index.html)
  ⎿  Read 240 lines
⏺ Update(index.html)
  ⎿  Updated index.html: +18 -2 lines
```

## Install

You need **Node.js 20.12 or newer**.

```bash
npm install -g @heireistech/heireischat-cli
```

(`pnpm add -g` and `yarn global add` work too.) This installs the `h-chat` command.

## Set up your API key (once)

Every developer uses their own free NVIDIA key:

1. Sign in at <https://build.nvidia.com>.
2. Open any model page and click **Get API Key**. Keys start with `nvapi-`.
3. Run:

```bash
h-chat login
```

The key is checked and saved to `~/.heireischat/config.json`, readable only by you. It is never stored in your projects. On CI or in containers, set the `NVIDIA_API_KEY` environment variable instead; it overrides the saved key.

## Use it

Run `h-chat` inside the project folder you want to work on. The agent can only touch files inside that folder.

```bash
cd my-project
h-chat
```

| Command | What it does |
|---|---|
| `h-chat` | Start a new conversation in the current folder |
| `h-chat -c` | Continue the most recent conversation here |
| `h-chat resume` | List saved conversations and pick one |
| `h-chat resume <id>` | Continue a conversation by ID (the last 6 characters are enough) |
| `h-chat sessions` | List saved conversations with their IDs |
| `h-chat config` | Show settings; `h-chat config set model <name>` to change the default model |
| `h-chat login` / `logout` | Save or remove your API key |
| `h-chat --version` | Print the version |

### Inside a session

| Input | What it does |
|---|---|
| `/help` | All commands and shortcuts |
| `/resume [id]` | Switch to an earlier conversation |
| `/clear` | Start a new conversation (the old one stays saved) |
| `/think` | Show or hide the model's reasoning |
| `/model <name>` | Switch model for this session |
| `/status` | Model, context used, requests used this minute |
| `/id` | Show this conversation's ID |
| `Esc` or `Ctrl+C` | Interrupt the current answer; `Ctrl+C` twice at the prompt to quit |
| `\` at end of line | Continue typing on a new line |

## What it can do

| Tool | Asks first? |
|---|---|
| Read files, list folders, search the code | No |
| Create, overwrite, append to or edit files | Yes: shows the file or a diff first |
| Run shell commands (PowerShell on Windows, bash elsewhere) | Yes: shows the command first |

At each permission prompt you can choose **yes**, **yes for the rest of this session**, or **no, and tell it what to do instead**.

### Safety

- File tools are confined to the folder you started `h-chat` in.
- `.env` and `.env.*` files are never read, written or searched.
- Commands time out after 2 minutes, and their output is capped.

## Conversations are saved

Every conversation is saved as you go to `~/.heireischat/sessions/`, grouped by project folder (the 30 most recent per folder are kept). If you close the terminal or interrupt a task, run `h-chat -c` and type `continue`. Saved conversations contain the files the agent read, and they stay on your machine.

## Rate limits

NVIDIA's free tier allows **40 requests per minute per key**. Every agent step (each tool call round) is one request. `h-chat` shows usage after each answer, slows down before hitting the limit, and retries automatically if the server says to wait. The limit is per developer, because everyone has their own key.

## Configuration

| Setting | How to set | Default |
|---|---|---|
| API key | `h-chat login` or `NVIDIA_API_KEY` | — |
| Model | `h-chat config set model <name>` or `HEIREIS_MODEL` | `qwen/qwen4-35b-a3b` |
| Max tokens per reply | `h-chat config set maxTokens <n>` or `HEIREIS_MAX_TOKENS` | 65536 |
| Thinking shown | `h-chat config set thinking on/off` | on |
| Data folder | `HEIREIS_HOME` | `~/.heireischat` |

The model must support tool calling. `/model <name>` warns you if it doesn't.

## Providers and models (2.0)

Any OpenAI-compatible provider works. Put its key in `.env` (in the project, next to `cli.js`, or in `~/.heireischat/.env`):

| Provider | Key variable | Example model spec |
|---|---|---|
| NVIDIA NIM (default) | `NVIDIA_API_KEY` | `nvidia:qwen/qwen4-35b-a3b` |
| Extra NVIDIA keys | `NVIDIA_API_KEY_<NAME>` → provider `nvidia-<name>` | `nvidia-work:deepseek-ai/…` |
| OpenAI / Anthropic | `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | `anthropic:claude-sonnet-5-5` |
| OpenRouter / Groq / Together | `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `TOGETHER_API_KEY` | `groq:<model>` |
| DeepSeek / Mistral / Gemini | `DEEPSEEK_API_KEY` / `MISTRAL_API_KEY` / `GEMINI_API_KEY` | `deepseek` (its default) |
| Ollama / LM Studio (local) | none | `ollama:llama3:8b` |

- `h-chat providers` shows which keys are set; `h-chat models nvidia llama` lists matching models.
- In a session: `/model` opens a picker, `/model <spec>` switches (and saves it as your default), `/models [provider] [filter]` browses the live list.
- If an NVIDIA key is refused for a model (401/403), the other NVIDIA keys are tried automatically. Turn this off with `"keyFailover": false`.
- Pin models to a key in settings: `"providers": { "nvidia-work": { "type": "nvidia", "keyEnv": "NVIDIA_WORK_KEY", "models": ["deepseek-ai/…"] } }`.

## Scripting: print mode, JSON, piping

```bash
h-chat -p "summarize src/api.js"                        # answer once, print it, exit
h-chat -p --output-format json "list the TODOs"          # one JSON object: result, session_id, usage…
h-chat -p --output-format stream-json "fix the tests"    # NDJSON events as they happen
cat error.log | h-chat -p "why does this fail?"          # piped input is added to the prompt
h-chat -c -p "and now add a test for it"                 # continue the last conversation
```

In print mode nobody can answer permission prompts, so file writes, commands and web fetches are refused unless you allow them: `--allowedTools "write_file,edit_file,run_command"` or `--dangerously-skip-permissions`. `-r <id>`, `-m <model>`, `--max-turns <n>` and `--append-system-prompt <text>` work in both modes. `h-chat update` updates the CLI (from git, or from npm once published).

## Customizing

| Feature | How |
|---|---|
| Themes | `/theme` (dark, light, ocean, forest, purple, high-contrast, mono), or `--theme` |
| Project memory | `/init` writes `HEIREIS.md`; `/memory add <note>`. Also reads `~/.heireischat/HEIREIS.md` and `HEIREIS.local.md`, and falls back to `AGENTS.md` / `CLAUDE.md` |
| Custom commands | Markdown files in `.heireischat/commands/` or `~/.heireischat/commands/`; `/name args`, with `$ARGUMENTS` and `$1…$9` in the file |
| Skills | Folders with a `SKILL.md` (see below); `/skills`, `/skills new <name>`, `/<skill> <task>` |
| Hooks | `hooks` in settings (see below); `/hooks` lists them |
| File mentions | `@src/app.js` or `@src/app.js#L10-40` attaches a file to your message |
| Settings | `~/.heireischat/settings.json`, `.heireischat/settings.json`, `.heireischat/settings.local.json` (later wins); `/config` shows them |

Built-in tools: read/list/search files, write/append/edit files, run commands, **web_fetch**, **web_search** (uses Brave with `BRAVE_API_KEY`, Tavily with `TAVILY_API_KEY`, otherwise DuckDuckGo, which often rejects automated requests), **todo_write** (task list; `/todos`) and **use_skill**.

### Skills

A skill is a playbook the model loads when a task matches it. Only each skill's name and description are in the prompt until it's loaded. HeireisChat ships with `frontend-design`, `web-app-scaffold`, `debugging`, `testing`, `code-review`, `git-workflow`, `api-design` and `skill-creator`. Add your own:

```
.heireischat/skills/<name>/SKILL.md     project skills (win over the rest)
~/.heireischat/skills/<name>/SKILL.md   your skills
.claude/skills, ~/.claude/skills         read too, so existing Claude-style skills work
```

```markdown
---
name: deploy-checklist
description: Use when deploying or releasing this app.
---
1. Run the tests…
```

The model can read the other files in a skill folder (references, templates, scripts). Settings: `"skills": { "readClaudeDirs": false, "disabled": ["git-workflow"], "paths": ["../shared-skills"] }`.

### Hooks and permissions

```json
{
  "permissions": { "allow": ["read_file", "web_fetch"], "deny": ["run_command"] },
  "hooks": {
    "PreToolUse":  [{ "matcher": "run_command|Bash", "command": "node scripts/check-command.js" }],
    "PostToolUse": [{ "matcher": "write_file|edit_file", "command": "npx prettier --write ." }],
    "SessionStart": [{ "command": "git status --short" }]
  }
}
```

Events: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse` and `Stop`. Each hook gets the event as JSON on stdin. Exit code `2` blocks the action, and stderr is passed to the model. For `SessionStart` and `UserPromptSubmit`, stdout is added to the context.

## Agent SDK

```js
import { query } from '@heireistech/heireischat-cli';

for await (const event of query({
  prompt: 'Find unused exports in src/',
  cwd: '/path/to/project',
  model: 'nvidia:qwen/qwen4-35b-a3b',
  allowedTools: ['read_file', 'search'],
  canUseTool: async (name, input) => name !== 'run_command',   // optional approval callback
})) {
  if (event.type === 'result') console.log(event.result);
}
```

The events are the same as `--output-format stream-json`. Also exported: `run(options)` (returns only the final result), `providers()`, `listModels(provider)`.

## IDE integrations

- VS Code: a task plus `Ctrl+Esc` keybinding in [integrations/vscode](../integrations/vscode/README.md).
- JetBrains: a terminal run configuration in [integrations/jetbrains](../integrations/jetbrains/README.md).

## Development

```bash
git clone <repo-url> && cd heireischat-cli
pnpm install
pnpm test          # offline tests
node cli.js        # run from source
```

During development, a `.env` file next to `cli.js` containing `NVIDIA_API_KEY=...` is picked up automatically. It is never included in the published package.

## License

MIT
