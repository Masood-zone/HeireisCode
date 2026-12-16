# Brief for Opus: polish the HeireisChat terminal UI

Give Opus this file, the Stitch screens in `docs/design/screens/`, and access to this repo.

---

## Your task

HeireisChat (`h-chat`) is an AI coding agent for the terminal, about 80% done. It already has the
main pieces: welcome header, user echo bar, tool calls, diffs, permission prompts, plan mode with
an approval step, slash and `@` suggestions, pickers, typing while busy, `/btw`, themes and a
status line. **This is a polish pass, not a rewrite.** Make the terminal output match the Stitch
screens and the design system below, so it feels as considered as Claude Code.

## Hard constraints

- **No new dependencies.** The only runtime dependency is `axios`. Draw everything with plain ANSI.
- Node ≥ 20.12, ES modules.
- Must work in Windows Terminal, the VS Code terminal, macOS Terminal/iTerm and Linux terminals.
- Must degrade cleanly: `NO_COLOR`, non-TTY output (`-p` print mode, pipes) and the `mono` theme
  print plain text with the same layout and no escape codes.
- Width: `cols()` is clamped to 40–120. Every screen must hold at 40, 80 and 120 columns. Never
  print a line wider than the terminal (it breaks the live area under the output).
- All colours come from the theme palette in `src/ui.js` (`THEMES`, `c.*`). No hard-coded colours
  elsewhere, except the two diff backgrounds you add to each theme (see below).
- Keep `out()` / `line()` as the only way to write, so the live area (`setLive`) stays correct.
- `pnpm test` must pass, and you add tests for what you change (see Testing).

## Where things live

| Screen | Code |
|---|---|
| 01 Welcome | `welcome()`, `headerNote()` in `src/ui.js`; called from `cli.js` |
| 02 Turn: user bar, tools, diffs, answer | `userEcho()`, `toolHeader()`, `toolResult()`, `diffLines()`, `MarkdownStream` in `src/ui.js`; event rendering in `src/render.js` |
| 02 End-of-turn summary | `footer(stats)` in `cli.js` |
| 03 Spinner, thinking, todos | `Spinner`, `ThinkingStream` in `src/ui.js`; todo rendering near `src/tools.js:575` |
| 04 Permission prompt | `permit()` in `src/tools.js` (~line 226–270), menu in `src/select.js` |
| 05 Plan approval | `exit_plan_mode` in `src/tools.js` (~500–560), `planRows()` in `src/ui.js` |
| 06/07 `/` and `@` suggestions | `src/suggest.js` |
| 08 Pickers | `choose()` in `cli.js`, `src/select.js` |
| 09 Typing while busy, `/btw` | `src/typeahead.js`, `src/btw.js`, `printAside()` in `cli.js` |
| 10 Errors, notices, status line | `statusLine()`, `rightAligned()` in `src/ui.js`; `notice()` and error paths in `cli.js`; retry line in `src/render.js` |

## Design system

### Grid
- Top-level lines start at column 2 (two spaces) except the user bar, which spans the full width.
- Anything that belongs to the line above hangs under `  ⎿  ` (5 columns); continuation rows use 5 spaces.
- One blank line between blocks (tool call, answer, summary). No blank lines inside a block.
- Boxes (`╭─╮ │ ╰─╯`) only for decisions: permission prompts, plan approval, UltraCode confirm.
  Box width `min(cols() - 2, 84)`.

### Colour roles (dark theme values; every theme defines the same keys)

| Key | Dark | Use |
|---|---|---|
| `light` | `#F5F1E6` | answers, paths, what the user typed, the selected menu row |
| `accent` | `#E8C468` | brand mark, headings, inline code, spinner, menu cursor `❯` |
| `grey` | `#8A93A8` | metadata, hints, tool results, rules, unselected rows |
| `green` | `#7FB069` | tool-call dot, success, auto mode, added lines |
| `red` | `#D16969` | errors, removed lines, UltraCode |
| `plan` | `#5FB3B3` | plan mode only |
| `bar` | `#2A2F3A` | background of the user's message |
| `addBg` *(new)* | `#1F3322` | background of added diff rows |
| `delBg` *(new)* | `#3A1F22` | background of removed diff rows |

Add `addBg`/`delBg` to every theme (pick values with readable contrast for light, ocean, forest,
purple, high-contrast). In `mono`, diffs fall back to `+`/`-` prefixes only.

Rule: colour means something. A screen is mostly `light` and `grey`; `accent` appears a few times.

### Glyphs (use exactly these, nowhere else)

`✧` brand / thinking · `❯` user message and menu cursor · `⏺` tool call · `⎿` result ·
`✻` end-of-turn summary and `/btw` · `⧉` attachment · `⧗` queued · `✔` success · `✗` failure ·
`☐ ☒` todos · `⏵⏵` auto · `◉` manual · `⏸` plan · `⏵⏵⏵` UltraCode.

### Components
- **Tool call:** `⏺ Name(arg)`: green dot, bold name, grey parens, ivory arg truncated to fit one row.
  Result: one grey summary line under `⎿` ("Read 142 lines", "3 matches in 2 files",
  "Updated x with 6 additions and 1 removal"). Long output: show at most 4 rows, then grey
  "… +N lines".
- **Diff:** line numbers right-aligned in grey, then `+`/`-`/space, then the code; added/removed rows
  get the `addBg`/`delBg` background across the full row width.
- **Spinner:** `✧ Verb… (12s · ↓ 640 tokens · esc to interrupt)`, one row, rewritten in place.
- **Thinking:** collapsed to one grey italic row by default once the answer starts; `/think` keeps
  the current toggle behaviour.
- **Menus** (permission, plan, pickers): title in bold ivory, rows numbered, selected row ivory
  with gold `❯` (teal in plan approval), others grey, hint row `↑↓ to choose · enter to confirm · esc to cancel`.
  Number keys pick directly.
- **Suggestions** (`/`, `@`): at most 6 rows under the prompt, two aligned columns, no box,
  matched characters underlined, hint row `tab to complete · enter to run · esc to close`.
- **Input area:** grey rule, `❯ ` prompt, grey rule, status line (mode left, `context 23% · 59k / 256k`
  right). Notices sit right-aligned on the row above the first rule.

## Acceptance checklist

Go screen by screen. A screen is done when, in a real terminal at 80 and 120 columns:

- [ ] Layout, glyphs and colour roles match the Stitch screen (the screen is the reference for
      spacing and hierarchy; this brief wins where they disagree).
- [ ] Nothing wraps unexpectedly or leaves stray rows when the window is resized mid-reply.
- [ ] `NO_COLOR=1` and `h-chat -p "…" | cat` print the same structure with no escape codes.
- [ ] The light theme reads clearly (screen 11).

## Testing

- Extend `test/tty.test.js` (it already drives a fake terminal) with one test per screen you touch:
  render the component at widths 40, 80 and 120, strip ANSI, and assert on the text layout.
- Add a test that no rendered row exceeds the width it was given.
- Add a `NO_COLOR` test for the user bar, diff and status line.
- Run `pnpm test` and report the result.

## Out of scope

- No GUI, web view or Electron app. No new commands or agent behaviour.
- Do not change permission rules (`src/permissions.js`) or the provider/API code.
- Do not rename commands, flags or settings.

## Deliver

Small commits, one per screen or component, each with its tests. At the end, list what changed per
screen and anything you chose not to match, with the reason.
