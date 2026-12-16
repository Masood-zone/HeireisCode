<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="../assets/logo-light.svg">
    <img src="../assets/logo.svg" alt="HeireisChat" width="420">
  </picture>
</p>

# HeireisChat CLI (`h-chat`)

An AI coding agent for your terminal. Ask it something in plain language and it reads your project, edits and creates files, and runs commands, asking you before it changes anything. It uses NVIDIA NIM models (default: `qwen/qwen4-35b-a3b`; also `moonshotai/kimi-k3.1-pro` with a 400K-token context, `nvidia/nemotron-3.5-super-vl-120b-a12b` and `z-ai/glm-5.3-flash`).

```
  ▄▄ ▄█▄ ▄▄
 ▀▄▄  ▀  ▄▄▀    HeireisChat CLI v2.0.0
  ▄▄▄   ▄▄▄     qwen/qwen4-35b-a3b · NVIDIA NIM
  ███▄▄▄███     C:\Users\you\my-project
  ███   ███

│ /help for commands · @file to attach · shift+tab to cycle modes · esc to interrupt

❯ add a dark-mode toggle to index.html

⏺ Read(index.html)
  ⎿  Read 240 lines
⏺ Update(index.html)
  ⎿  Updated index.html: +18 -2 lines
────────────────────────────────────────────────────────────
❯
────────────────────────────────────────────────────────────
  ⏵⏵ auto mode on (shift+tab to cycle)        4k/400k context (1%)
```

## Install

You need **Node.js 20.12 or newer**.

```bash
npm install -g @heireistechcompany/heireischat-cli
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

The key is checked and saved to `~/.heireischat/config.json`, readable only by you. It is never stored in your projects. On CI or in containers, set the `NVIDIA_API_KEY` environment variable instead; it overrides the saved key. `h-chat whoami` shows which providers you are logged in to, and `echo $KEY | h-chat login` or `h-chat login --token <key>` work without a prompt.

Other providers and web search log in the same way: `h-chat login groq`, `h-chat login tavily`, `h-chat login nvidia-work` (an extra NVIDIA key).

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
| `/compact [focus]` | Summarize the conversation to free up context; optional text says what the summary should focus on |
| `/think` | Show or hide the model's reasoning |
| `/model <name>` | Switch model (saved as your default). A model that is not in your list yet is added to it, so it shows in `/model` and `h-chat models` from then on |
| `/plan [task]` | Turn on plan mode (and start planning a task); `/plan` again shows the plan, `/plan off` leaves |
| `/status` | Model, context used, requests used this minute |
| `/id` | Show this conversation's ID |
| `Esc` or `Ctrl+C` | Interrupt the current answer; `Ctrl+C` twice at the prompt to quit |
| `/btw <question>` | A quick side question, answered without tools and kept out of the conversation. Works while a reply is running: the answer shows under the output |
| `Shift+Enter` | New line in your message. `Ctrl+J` and `\` at the end of a line do the same in any terminal; run `/terminal-setup` if Shift+Enter sends instead |
| `@` | List the files and folders here: ↑ ↓ to choose, Tab or Enter to insert (a folder opens it) |
| Typing while a reply runs | What you type shows under the output. **Enter** queues it: queued messages are sent together when the reply finishes. **Backspace** on an empty line takes the last queued message back to edit; **Esc** still interrupts (queued messages then run next) |
| `Shift+Tab` | Cycle modes: Auto → Manual → Plan; the line under the input shows the current one |

Menus (permission prompts, plan approval, `/mode`, `/model`, `/theme`, `/resume`) work with the arrow keys: **↑ ↓** to move, **Enter** to pick, a number to pick at once, **Esc** to cancel.

## What it can do

It reads, lists and searches files; creates, overwrites, appends to and edits files; runs shell commands (PowerShell on Windows, bash elsewhere); fetches web pages and searches the web. Whether it asks first depends on the permission mode.

### Permission modes

| | **Auto** (default) | **Manual** | **Plan** | **UltraCode** |
|---|---|---|---|---|
| Read, list, search files | runs | asks | runs | runs, anywhere on disk |
| Create or edit files in the project | runs | asks | **refused** | runs, anywhere on disk |
| Safe commands (`git status`, `npm test`, `ls`, `tsc`…) | runs | asks | read-only ones run (`git status/diff/log`, `ls`, `cat`, `grep`…); the rest are refused | runs |
| Risky or unknown commands (`rm -rf`, `git push`, `npm publish`, `-g` installs, `curl … \| sh`, `sudo`…) | **asks** | asks | refused | runs |
| Web search and fetch | runs | asks | runs | runs |
| `.env` files | blocked | blocked | blocked | **allowed** |

- Start in a mode: `h-chat --mode manual` (or `auto`, `plan`, `ultracode`). `--dangerously-skip-permissions` is the same as `--mode ultracode`.
- Change it in a session: `/mode` (picker) or `/mode manual`. **Shift+Tab** cycles Auto → Manual → Plan. UltraCode is only reachable with `/mode ultracode` or `--mode`, and `/mode` makes you type `yes` first.
- `/mode` saves your choice as the default (`"permissions": { "mode": "auto" }` in `~/.heireischat/settings.json`), except Plan, which is for one task at a time. A team can set a default per project in `.heireischat/settings.json`.
- The current mode is shown on the status line under the input, after every answer and in `/status`.

### Plan mode

Use it for bigger changes, when you want to agree on the approach before any file is touched.

1. `/plan add a login page` (or Shift+Tab to **⏸ plan mode on**, then describe the task).
2. HeireisChat explores the project read-only and may ask you questions.
3. It shows the plan in a box and asks **Would you like to proceed?**
   - **Yes, and auto-accept edits** switches to Auto and it starts building.
   - **Yes, and manually approve edits** switches to Manual.
   - **No, keep planning** lets you say what to change; it revises the plan and asks again.
4. Plans are saved to `~/.heireischat/plans/`. `/plan` (while in plan mode) or `/plan show` prints the current one; `/plan off` leaves plan mode.

In print mode (`h-chat -p --mode plan "…"`) the plan is printed and nothing is changed. With the SDK, `permissionMode: 'plan'` works the same way; a `canUseTool` that allows `exit_plan_mode` approves the plan and the run continues in Auto.

At each prompt you can choose **yes**, **yes for the rest of this session**, or **no, and tell it what to do instead**.

In Auto mode a command runs on its own only if every part of it (split on `&&`, `;`, `|`) is on the safe list and nothing in it looks destructive. Anything it doesn't recognise asks. The list is in `src/permissions.js`.

### Safety

- In Auto and Manual, file tools are confined to the folder you started `h-chat` in, and `.env` and `.env.*` files are never read, written or searched.
- **UltraCode turns those guards off.** Use it only in a folder you can afford to lose, or one under git with everything committed.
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

Any OpenAI-compatible provider works. Log in to it with `h-chat login <provider>` (for example `h-chat login groq`), or set its key variable in the environment:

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

In print mode nobody can answer permission prompts, so whatever the mode would ask about is refused. In Auto that is only risky commands; in Manual it is everything. Allow more with `--allowedTools "run_command"` or `--mode ultracode`. `-r <id>`, `-m <model>`, `--max-turns <n>` and `--append-system-prompt <text>` work in both modes. `h-chat update` updates the CLI (from git, or from npm once published).

## Customizing

| Feature | How |
|---|---|
| Themes | `/theme` (dark, light, ocean, forest, purple, high-contrast, mono), or `--theme` |
| Project memory | `/init` writes `HEIREIS.md`; `/memory add <note>`. Also reads `~/.heireischat/HEIREIS.md` and `HEIREIS.local.md`, and falls back to `AGENTS.md` / `CLAUDE.md` |
| Custom commands | Markdown files in `.heireischat/commands/` or `~/.heireischat/commands/`; `/name args`, with `$ARGUMENTS` and `$1…$9` in the file |
| Skills | Folders with a `SKILL.md` (see below); `/skills`, `/skills new <name>`, `/skills add <list>`, `/<skill> <task>` |
| Permission mode | `/mode`, Shift+Tab, `/plan`, `--mode`, or `"permissions": { "mode": … }` in settings |
| Update notices | A right-aligned line over the input says when an update is available (checked in the background, at most every 12 hours) or was installed while you work (*Restart to update*). Turn the check off with `"autoUpdateCheck": false` or `HEIREIS_NO_UPDATE_CHECK=1` |
| Hooks | `hooks` in settings (see below); `/hooks` lists them |
| File mentions | `@src/app.js` or `@src/app.js#L10-40` attaches a file to your message |
| Settings | `~/.heireischat/settings.json`, `.heireischat/settings.json`, `.heireischat/settings.local.json` (later wins); `/config` shows them |
| Long tasks | No limit on steps per task: the agent keeps going until it's done (Esc / Ctrl+C stops it). `--max-turns <n>` or `"maxTurns"` in settings sets a cap |
| Auto-compact | When the conversation reaches 80% of the model's context window, the older part is summarized so the task can continue. Turn off with `"autoCompact": false` (or `HEIREIS_AUTO_COMPACT=0`); tune with `"autoCompactThreshold": 0.8` and `"contextWindow"` for models whose provider doesn't report one (default 128k) |

Built-in tools: read/list (with a `depth` tree view)/search files, write/append/edit files, **move_file** (moves or renames, then lists the imports to fix), run commands, **web_fetch**, **web_search** (uses Brave with `BRAVE_API_KEY`, Tavily with `TAVILY_API_KEY`, otherwise DuckDuckGo, which often rejects automated requests), **todo_write** (task list; `/todos`) and **use_skill**.

### Skills

A skill is a playbook the model loads when a task matches it. Only each skill's name and description are in the prompt until it's loaded. HeireisChat ships with its own skills (`project-architecture`, `frontend-design`, `web-app-scaffold`, `debugging`, `testing`, `code-review`, `git-workflow`, `api-design`, `skill-creator`). `project-architecture` holds your preferred folder layouts (Next.js App Router, Express API, React client, backend+frontend monorepo) and a playbook the agent follows when you ask it to improve or restructure a project. HeireisChat also ships a set installed from [claude-code-templates](https://www.aitmpl.com) (senior-backend/frontend/fullstack/security, typescript-expert, nextjs-best-practices, postgres-best-practices, docker-expert, mcp-builder and more). `h-chat skills list` shows them all. Add your own:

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

#### Installing skills from claude-code-templates

Paste the catalog's install command, or only its skill list:

```bash
h-chat skills add "npx claude-code-templates@latest --skill development/senior-backend,productivity/humanizer"
h-chat skills add development/docker-expert,development/mcp-builder --project   # into .heireischat/skills
h-chat skills add development/seo --bundle      # into HeireisChat's own skills/ folder: commit it and the whole team gets it
h-chat skills remove docker-expert              # same --project / --bundle flags
```

Inside a session use `/skills add …`. HeireisChat runs the catalog's installer in an empty temp folder, copies each skill folder (SKILL.md, references, scripts) into place and records where it came from in `skills.lock.json`. Nothing in a skill is run during install. Without a flag, skills go to `~/.heireischat/skills` (this machine only). Skills already installed are skipped unless you add `--force`.

- Skills whose licence forbids copying or redistribution are skipped. Anthropic's `pdf-anthropic` is one of them; `pdf-processing-pro` covers PDFs instead.
- The catalog downloads through GitHub's API, which allows 60 anonymous requests an hour. A long list can hit that limit. Failed skills are listed with the reason; run the same command again later and only the missing ones are fetched.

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
import { query } from '@heireistechcompany/heireischat-cli';

for await (const event of query({
  prompt: 'Find unused exports in src/',
  cwd: '/path/to/project',
  model: 'nvidia:moonshotai/kimi-k3.1-pro',
  permissionMode: 'auto',                                      // 'auto' | 'manual' | 'ultracode'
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

During development (running from a git checkout), a `.env` file next to `cli.js` containing `NVIDIA_API_KEY=...` is picked up automatically. The published package never reads `.env` files: users log in with `h-chat login`. `.env` files are never included in the published package.

## License

MIT
