# HieriesChat CLI: the MiMoCode look

Goal: make the `h-chat` terminal UI look and feel like MiMoCode's: a calm neutral grey
base, one warm orange primary, indigo for structure, panels instead of boxes and rules.
Copying MiMoCode's look is approved (2026-12-16). The **name and the halo-H logo stay
HieriesChat's**. We take MiMoCode's visual language, not its brand.

This covers the CLI only. The HieriesCode web/desktop app keeps its own light-first direction
(docs/design/).

## What MiMoCode is
MiMoCode 0.1.18 (`@mimo-ai/cli`) is a fork of opencode: a full-screen TUI. Its default
theme, `mimocode`, was read straight from the installed binary:

| Role | Dark | Light |
|---|---|---|
| background / panel / element | `#0a0a0a` / `#141414` / `#1e1e1e` | `#ffffff` / `#fafafa` / `#f5f5f5` |
| border / border subtle | `#484848` / `#3c3c3c` | `#b8b8b8` / `#d4d4d4` |
| text / muted | `#eeeeee` / `#808080` | `#1a1a1a` / `#8a8a8a` |
| primary (links, list bullets, inline code, functions) | `#FF6A00` | `#C45200` |
| secondary | `#FF8A3C` | `#C45200` |
| accent (headings, keywords) | `#818CF8` | `#4338CA` |
| error / warning | `#FB7185` / `#FBBF24` | `#E11D48` / `#B45309` |
| diff added / removed | `#4fd6be` / `#c53b53` | `#1e725c` / `#c53b53` |
| diff added bg / removed bg | `#20303b` / `#37222c` | `#d5e5d5` / `#f7d8db` |
| markdown strong / emph | warning orange / yellow `#e5c07b` | `#B45309` / `#b0851f` |

Its layout (opencode lineage): no boxes or horizontal rules. Messages are set apart by a
thick left bar (`┃`) on a panel background. Assistant text is plain and indented. Tools are
one muted line each (`→ Read`, `✱ Grep`, `$ cmd`, `← Edit`), and bigger output goes in a
panel. Each reply ends with a `▣ Mode · model · time` line. The prompt is a panel with a
left bar and a meta row (mode, model, provider).

## The constraint
HieriesChat is an **inline** CLI: readline plus scrollback, not an alternate-screen TUI.
We keep it that way, because a full-screen rewrite would be a separate project and would
lose scrollback, copy/paste and the tested input stack. We carry over every visual rule
that works inline.

## Phases

1. **Tokens.** Make the MiMoCode palette the default `dark`/`light` theme, with extra roles
   (`secondary`, `indigo`, `warn`, `panel`, `element`, `border`). The old brand palettes
   stay as `halo`/`halo-light`. `/theme` previews the new roles.
2. **Transcript.** Your message is a panel with a primary `┃` bar and padding rows.
   Assistant text has no `⏺` and is indented under the bar column. Markdown uses MiMoCode's
   roles: indigo headings, orange bullets and inline code, warning-orange bold. Code
   fences go on a panel. Thinking is a muted italic block with a dim `│`. Tool lines use the
   MiMoCode glyph set, with results in a muted indented line. Diffs get added/removed
   backgrounds. The end-of-reply line becomes `▣ Auto · model · 4.2s · ↑12k ↓800`.
3. **Prompt area.** Replace the `───` rules around the input with a panel input: a `┃`
   bar in the mode colour and a meta row under it (`Auto  model  provider`). A dim hint row
   (`shift+tab mode · / commands · @ files · esc interrupt`) goes on the right, and
   context use goes on the meta row. The spinner becomes MiMoCode's sliding block
   (`■■■⬝⬝⬝⬝⬝`) in primary.
4. **Welcome.** Keep the halo-H pixel logo with the name, version and cwd beside it, all
   in the new tokens, plus one tip line. No `│` header note.
5. **Overlays.** Make the slash list, `@` file list, pickers, permission and plan approval
   match MiMoCode's dialogs: a panel background, the selected row on a primary background,
   no rounded box borders, and a muted key-hint footer.
5b. **Full-screen mode (decided 2026-12-16: the default; `h-chat --inline` keeps scrollback mode).**
   MiMoCode's centred home screen and retractable sidebar need the whole screen, so the
   interactive CLI gets a full-screen mode (alternate screen) with the same agent underneath:
   - `src/home.js` + `src/wordmark.js`: the home screen. The pixel HIERIESCHAT wordmark
     ("HIERIES" primary, "CHAT" grey, a line outline one cell down-right), "HieriesTechCompany"
     over its top-right corner, the input panel, key hints, a tip, the folder bottom-left, the
     version bottom-right, and faint stars.
   - `src/tui/vt.js`: an in-memory transcript. `out()` in ui.js writes there instead of
     stdout, so every existing renderer (markdown, tools, diffs, commands) works unchanged.
   - `src/tui/keys.js`: raw input parsing (keys, bracketed paste, mouse wheel).
   - `src/tui/editor.js`: the multi-line input editor with history.
   - `src/tui/app.js`: the views. Home until the first message, then the session view:
     transcript (scrolls with the wheel and PgUp/PgDn), the input panel at the bottom, and a
     sidebar on the right (title, context use, mode and model, modified files, todos). The
     sidebar hides under ~110 columns and toggles with Ctrl+B. Menus and approvals are
     centred dialogs.
   - cli.js plugs in through the hooks it already has: `readInput`, `ask`, `select`.
6. **QA.** Run `pnpm test` (update glyph-based asserts). Compare side by side with
   `mimo` at the same terminal size, dark and light. Check `NO_COLOR`/`mono`, an 80-column
   width, Windows Terminal and the VS Code terminal.

Each phase is one commit and can ship on its own.
