# HeireisChat CLI: next features plan

Status: draft for review, nothing implemented yet (2026-12-16, after 2.1.0).

This plan compares `h-chat` 2.1.0 with the Claude Code CLI reference
(https://code.claude.com/docs/en/cli-reference) and picks what is worth building for HeireisChat.
The aim is not to copy Claude Code. It is to take the ideas that make an agent CLI more useful for
day-to-day coding, scripting and teams, and fit them to HeireisChat. The main provider is NVIDIA NIM,
so every item has to work there first.

## Where h-chat stands today

Already in place (no work needed): interactive and print mode (`-p`), `--output-format text|json|stream-json`,
`--include-partial-messages`, `-c` / `-r`, session IDs, `-m`, `--allowedTools` / `--disallowedTools`,
permission modes (auto, manual, plan, ultracode), `--max-turns`, `--append-system-prompt`, `update`,
`login` / `logout` / `whoami`, skills, custom commands, hooks (5 events), memory file, `/compact`,
fallback model (setting), effort (`/effort`), sub-agents (`task` tool), `/stats`, the update notice.

Missing, compared with the reference:

| Area | Claude Code has | h-chat |
|---|---|---|
| Tools from outside | MCP servers (`mcp add/list/remove`, `--mcp-config`, `--strict-mcp-config`) | none |
| Undo | file checkpoints and `/rewind` | done in 2.2.0 (`/undo`, `/rewind`, Esc Esc; in memory, files only) |
| Custom agents | `--agents` JSON, `--agent`, agent files | one built-in read-only helper |
| System prompt | replace (`--system-prompt[-file]`), `--append-system-prompt-file` | append only |
| Per-run settings | `--settings`, `--setting-sources`, `--add-dir`, `--tools` | settings files only |
| Session control | `--name` / `/rename`, `--fork-session`, `--no-session-persistence`, resume by name | ID only |
| Scripting output | `--json-schema`, `--input-format stream-json`, `--max-budget-usd`, `--verbose`, `--debug` | partly |
| Model flags | `--effort`, `--fallback-model a,b` | settings or slash command only |
| Permissions | `acceptEdits` mode, scoped rules such as `Bash(npm test*)` | tool names only |
| Troubleshooting | `doctor`, `--safe-mode`, `--bare`, typo suggestions for subcommands | none |
| Workspace | `--worktree` / `-w`, background sessions (`--bg`, `agents`, `attach`, `logs`, `stop`) | none |
| Housekeeping | `purge`, `import` (bring config over from other agents) | none |

Left out on purpose (not useful for a NIM-based CLI, or tied to Anthropic's own services): Remote Control,
cloud sessions and `--teleport`, self-hosted runners, the gateway, Chrome integration, channels,
`--advisor`, `--betas`, ultrareview, the auto-mode classifier, the plugin marketplace.

## Phase 1: Scripting and per-run control (small, high value)

These are mostly flag parsing plus small changes. They make `h-chat -p` usable in scripts and CI.

1. **System prompt flags.** `--system-prompt <text>`, `--system-prompt-file <path>` (replace the default),
   `--append-system-prompt-file <path>`. Replacing drops the built-in tool and safety rules, so print a
   one-line warning in interactive mode. The prompt is built once per conversation, which keeps NIM's cache.
2. **Model flags.** `--effort low|medium|high`, `--fallback-model a,b` (a list, tried in order; the
   setting becomes a list too).
3. **Per-run settings.** `--settings <file|json>` (merged over the files for this run),
   `--setting-sources user,project,local`, `--add-dir <paths…>` (extra folders the file tools may touch),
   `--tools "read_file,search"` (limit the built-in tools; `""` = none).
4. **Session control.** `--name` / `-n` and `/rename` (resume by name as well as ID), `--fork-session`
   (resume into a new ID), `--no-session-persistence` (print mode, nothing saved), resume from a `.jsonl` path.
5. **Structured output.** `--json-schema <schema|file>`: the final answer must be JSON that matches the
   schema. Ask NIM for it through `response_format: json_schema` (or `nvext.guided_json`) on the final
   request where the model supports it; always validate locally and retry once on a mismatch.
   Check which NIM models accept it before relying on it.
6. **Streaming input.** `--input-format stream-json` so a host program can send several messages to one
   print-mode run (pairs with the existing `stream-json` output).
7. **Spend cap.** `--max-tokens-budget <n>` (tokens rather than dollars, since NIM credits aren't priced
   per token here): stop when the run's input + output tokens pass the cap, sub-agents included.
8. **Diagnostics.** `--verbose` (full turn-by-turn output in print mode), `--debug [filter]` and
   `--debug-file <path>` (request timing, retries, hook runs, tool calls), typo suggestions for subcommands
   (`h-chat udpate` → "Did you mean update?").

Done when: each flag is in `--help` and the README, has a test, and the existing tests and evals still pass.

## Phase 2: Safety and undo (medium)

1. **Checkpoints and `/rewind`.** *Done in 2.2.0* (src/checkpoint.js): kept in memory for the running session;
   still open: keeping them on disk across `/resume`, and cutting the conversation back on rewind.
   Before any write, edit, move or append, keep the file's previous content
   (per session, under `~/.heireischat/history/<session>/`). `/rewind` lists the user's messages; picking one
   restores the files as they were then and, if asked, cuts the conversation back to that point.
   Commands run by `run_command` can't be undone; `/rewind` says so.
2. **`accept-edits` mode.** File edits inside the project run without asking; commands still ask.
   Goes in the Shift+Tab cycle between manual and auto.
3. **Scoped permission rules.** `permissions.allow` / `deny` entries like `run_command(npm test*)`,
   `edit_file(src/**)`, `web_fetch(domain:github.com)`, in settings and in `--allowedTools` / `--disallowedTools`.
   A deny rule always wins.
4. **`--safe-mode` and `--bare`.** Safe mode turns off hooks, skills, custom commands and MCP servers for
   troubleshooting; bare mode also skips the memory file and project snapshot (fastest start, smallest prompt).
5. **`h-chat doctor`.** Read-only check: Node version, install type (npm or git), newest version on npm,
   which providers have keys (never print them), whether NIM answers, settings files that fail to parse,
   hooks whose commands don't exist, ripgrep present.

Done when: rewind is covered by tests (write → edit → rewind restores both files), and the permission rules
have a table-driven test.

## Phase 3: Extensibility (large, biggest gap)

1. **MCP client.** Connect to MCP servers so users can add tools (GitHub, databases, browsers, docs) without
   changes to h-chat.
   - Transports: stdio first, then streamable HTTP. OAuth later.
   - Config: `.heireischat/mcp.json` (project, shareable) and user-level; `--mcp-config <file|json>`,
     `--strict-mcp-config`.
   - Commands: `h-chat mcp add <name> -- <command…>`, `h-chat mcp add --http <name> <url>`, `mcp list`,
     `mcp remove`, `/mcp` in a session.
   - Tools appear as `mcp__<server>__<tool>`, go through the same permission rules, and are listed in a fixed
     order so the prompt cache isn't broken.
   - Many MCP servers bring a lot of tools: if the total passes a threshold, add a small `find_tool` tool and
     load tool schemas on demand, because smaller NIM models get worse with long tool lists.
   - New dependency: the official MCP TypeScript SDK (`@modelcontextprotocol/sdk`). Load it lazily, as with
     the Anthropic SDK.
2. **Custom agents.** Agent files in `.heireischat/agents/<name>.md` (frontmatter: description, tools, model,
   mode; the body is the prompt), `--agents <json|file>` for one run, `--agent <name>` to run the main session
   as that agent. The `task` tool takes an `agent` argument, so the model can pick "reviewer" or "test-writer".
3. **More hook events.** `SessionEnd`, `PreCompact`, `SubagentStop`, `Notification` (the CLI is waiting for
   the user), plus `--include-hook-events` in stream-json output.
4. **Output styles.** `.heireischat/output-styles/*.md` to change how the assistant writes (e.g. teaching
   mode, terse mode) without replacing the system prompt; `/output-style` to switch.

Done when: an MCP server from the official examples (e.g. the filesystem server) works end to end over stdio
and HTTP in a test, and a custom agent is used by `task` in a test.

## Phase 4: Workspace and housekeeping (medium to large)

1. **Worktrees.** `h-chat -w [name]` creates a git worktree under `.heireischat/worktrees/<name>` on a new
   branch and starts the session there, so several sessions can change the same repo without clashing.
   `-w #123` (GitHub PR number) checks out that PR's branch.
2. **Background sessions.** `h-chat --bg "task"` starts a session with no terminal and prints its ID;
   `h-chat agents` lists them, `h-chat logs <id>`, `h-chat attach <id>`, `h-chat stop <id>`. Needs a small
   supervisor process; do it after worktrees, since background work usually wants its own worktree.
3. **`h-chat purge [path]`.** Delete saved conversations, checkpoints and history for a project
   (`--dry-run`, `-y`).
4. **`h-chat import`.** Bring config over from other agents: `CLAUDE.md` → `HEIREIS.md`, `.claude/skills`,
   `.claude/commands`, `.claude/agents`, `.mcp.json`. Dry run first, then copy. Useful for users moving from
   other tools.
5. **Images.** `@image.png` and pasted images, sent only to models that accept images (NIM's vision models);
   other models get a clear message instead.

## Order and size

| Phase | Size | Why this order |
|---|---|---|
| 1 Scripting and per-run control | S–M | Quick wins; mostly flags; makes CI and scripting use solid |
| 2 Safety and undo | M | Rewind and scoped rules make it safe to give the agent more freedom |
| 3 Extensibility | L | Biggest gap (MCP), builds on Phase 2's permission rules |
| 4 Workspace and housekeeping | M–L | Worktrees and background sessions build on everything above |

Each phase ends with a minor release (2.2.0, 2.3.0, …), the README and `docs/GUIDE.md` updated, tests, and the
eval suite run on the default NIM model to check nothing got worse.

## Decisions needed before starting

1. **MCP:** stdio only at first, or stdio and HTTP together? OAuth for remote servers now or later?
2. **Background sessions:** worth it now, or stop after worktrees?
3. **Import from other agents:** include it, or keep h-chat's config separate?
4. **Images:** which NIM vision model should be the default when an image is attached?
