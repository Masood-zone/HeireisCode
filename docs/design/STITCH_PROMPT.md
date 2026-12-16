# HeireisChat CLI — Stitch design prompts

How to use this file:

1. Open Google Stitch and start a new **Web** project (desktop canvas, 1440 px wide).
2. Paste the **Master prompt** first. It sets the style for every screen.
3. Then paste the **screen prompts** one at a time, in order, in the same project. Each one makes one screen.
4. Export all screens as PNG (and HTML if offered) into `docs/design/screens/`, named `01-welcome.png`, `02-turn.png` and so on.
5. Hand those images plus [OPUS_BRIEF.md](OPUS_BRIEF.md) to Opus.

Stitch draws web pages, not terminals, so every prompt asks for **a terminal window mockup**: a dark window with a monospace character grid. The point is to settle spacing, colour and hierarchy on a picture before anyone writes ANSI codes.

---

## Master prompt (paste first)

```
Design a set of desktop screens that are each a single terminal window mockup for "HeireisChat CLI"
(command: h-chat), an AI coding agent that runs in the terminal, in the spirit of Claude Code.

The whole product is text in a monospace grid. Do NOT design a web app, sidebar, cards, buttons,
avatars, icons or chat bubbles. Everything must be something a terminal can actually print:
monospace characters, foreground colours, one background shade for the user's message, bold and
italic. Box-drawing characters (╭ ╮ ╰ ╯ │ ─) are allowed only where a prompt asks for a box.

Window: a terminal window 1200 px wide, about 100 columns by 36 rows, macOS-style title bar with
three dots and the title "h-chat — ~/projects/acme-api". Window background #14161C.
Font: JetBrains Mono 14 px, line height 1.45. Every element sits on the character grid; indents are
whole characters (2 or 5 spaces), never pixel offsets.

Colour palette (dark theme, use exactly these):
- background      #14161C
- text / light    #F5F1E6  (ivory: answers, file names, what the user typed)
- accent          #E8C468  (halo gold: brand mark, headings, inline code, the spinner)
- grey            #8A93A8  (all metadata, hints, tool results, rules)
- green           #7FB069  (success, tool-call dots, auto mode, added diff lines)
- red             #D16969  (errors, removed diff lines, UltraCode mode)
- plan teal       #5FB3B3  (plan mode only)
- user bar        #2A2F3A  (full-width background behind the user's own message)

Rules that make it feel professional:
- Colour carries meaning, never decoration. Most text on screen is ivory or grey.
- Gold is rare: at most a few touches per screen.
- One left rail: top-level lines start at column 2; anything that belongs to the line above is
  indented under "  ⎿  " (5 columns).
- Generous blank lines between turns, none inside a block.
- No emoji. Glyph vocabulary, used consistently:
  ✧ brand mark / thinking   ❯ the user's message    ⏺ a tool call      ⎿ its result
  ✻ end-of-turn summary     ⧉ attached file          ✔ success          ✗ failure
  ⏵⏵ auto mode   ◉ manual mode   ⏸ plan mode   ⏵⏵⏵ UltraCode
- The bottom of every screen is the input area: a grey full-width rule, the prompt line "❯ " with
  the cursor, another grey rule, then a status line: mode on the left, context use on the right.
```

---

## Screen prompts (one at a time)

### 01 — Welcome

```
Screen "01 Welcome": the first thing you see after typing h-chat in a project.

Top-left, a 3-row mascot drawn in characters: a gold halo " ╭─✧─╮ " over a blocky ivory-and-gold
letter H made of "█▌═══▐█" and "█▌   ▐█". To its right, three lines:
  "HeireisChat CLI" bold ivory + " v2.0.0" grey
  "nvidia:moonshotai/kimi-k3.1-pro · NVIDIA NIM · 256k context" grey
  "~/projects/acme-api" grey
Below, a grey side-bar note: "│ /help for commands · @ to attach files · shift+tab to switch modes".
Below that, a grey "Tips" block of three short lines (e.g. "Run /init to write HEIREIS.md for this project").
Lots of empty space, then the input area at the bottom with an empty prompt and a blinking block
cursor. Status line: green "⏵⏵ auto mode on" + grey " (shift+tab to cycle)" on the left,
nothing on the right. Calm, sparse, confident.
```

### 02 — A working turn (the most important screen)

```
Screen "02 Working turn": a conversation in progress. From top to bottom:

1. The user's message on a full-width #2A2F3A bar: "❯ add rate limiting to the /login route and a test".
2. Blank line, then gold "✧" + grey italic "Thinking…" collapsed to one line with grey "(ctrl+o to expand)".
3. A tool call: green "⏺" + bold ivory "Read" + grey "(" ivory "src/routes/auth.ts" grey ")".
   Under it: grey "  ⎿  Read 142 lines".
4. A grouped call: green "⏺" bold "Search" grey "(pattern: \"rateLimit\")" → "  ⎿  3 matches in 2 files".
5. An edit with an inline diff: green "⏺" bold "Update" grey "(src/routes/auth.ts)" →
   "  ⎿  Updated src/routes/auth.ts with 6 additions and 1 removal", then 8 diff rows indented 5
   columns: grey line numbers, removed rows with a dark red background (#3A1F22) and "-",
   added rows with a dark green background (#1F3322) and "+", context rows plain grey.
6. A command: green "⏺" bold "Bash" grey "(npm test -- auth)" → two grey result lines ending
   with a green "✔ 14 passed".
7. The assistant's answer in ivory Markdown: one short paragraph, a 3-item bullet list, inline code
   in gold, one bold phrase.
8. End-of-turn summary in grey: gold "  ✻ " + "Done in 41.2s · ↑ 18.4k ↓ 2.1k tokens · 7 requests".
Then the input area. Status line right side: grey "context 23% · 59k / 256k".
```

### 03 — Thinking / streaming state

```
Screen "03 Streaming": same layout as screen 02 but the turn is still running. Under the last tool
call, a single live spinner line: gold "✧" then ivory "Pondering…" then grey
"(18s · ↓ 640 tokens · esc to interrupt)". Under it, a small grey todo list the agent keeps:
"  ⎿  ☒ Read the auth routes" (struck-through grey), "     ☐ Add limiter middleware" (bold ivory,
the current one), "     ☐ Write the test" (grey). The input area below shows text the user is
typing while waiting: "❯ also log blocked attempts" and a grey hint at the right of the rule
"enter to queue".
```

### 04 — Permission prompt

```
Screen "04 Permission": the agent wants to run a risky command in auto mode. After a tool header
"⏺ Bash(rm -rf dist && npm run build)", draw a rounded box (╭─╮ │ ╰─╯) in grey, 80 columns wide,
containing:
  bold ivory "Run this command?"
  blank
  the command in gold, indented 2
  grey "Deletes files outside the usual safe list."
  blank
  a vertical menu, the selected row in ivory with a gold "❯" in front, others grey:
    "❯ 1. Yes"
    "  2. Yes, and don't ask again for npm run build in this project"
    "  3. No, and tell h-chat what to do instead  (esc)"
Below the box, grey hint "↑↓ to choose · enter to confirm". The input area is hidden on this screen.
```

### 05 — Plan mode and plan approval

```
Screen "05 Plan approval": the status line at the bottom reads teal "⏸ plan mode on" + grey
" (shift+tab to cycle)". Above, after a few read-only tool calls, a rounded box drawn in teal
#5FB3B3, 84 columns wide, titled on its top border " Plan " in bold teal. Inside, a Markdown plan:
a gold heading "Add rate limiting to /login", then 4 numbered steps in ivory with file paths in
gold inline code, then a grey "Risks" line. Under the box, a menu:
  teal "❯ 1. Yes, and auto-accept edits"
  "  2. Yes, and approve each edit"
  "  3. No, keep planning  (esc)"
Teal is the only accent colour on this screen; gold appears only in the plan text.
```

### 06 — Slash command palette

```
Screen "06 Commands": the user has typed "/mo" at the prompt. Directly under the prompt line (and
pushing the status line down), a list of up to 6 matches, two columns aligned: command in ivory,
description in grey. The first row is highlighted: gold "❯" marker and the command in gold.
  /model [spec]      pick or set the model
  /models [prov]     browse a provider's models
  /mode [name]       permission mode: auto, manual, plan or ultracode
  /memory [add …]    show memory files, or add a note
Below the list, grey "tab to complete · enter to run · esc to close". No box around the list.
```

### 07 — @ file picker

```
Screen "07 Attach": the user typed "fix the bug in @src/ro". Under the prompt, a list of matching
paths in the same style as screen 06: folders end with "/" in grey, files in ivory, matched
characters underlined. First row highlighted. After choosing, show (as a second small state at the
bottom of the canvas) the sent message followed by grey "  ⧉ Attached src/routes/auth.ts (142 lines)".
```

### 08 — Pickers: mode, model, theme

```
Screen "08 Pickers": three stacked examples of the same arrow-key picker component, separated by
blank lines, each a bold ivory title then rows:
(a) "Permission mode": rows "Auto" green, "Manual" gold, "Plan" teal, "UltraCode" bold red, each
    followed by a grey description; the current row ends with grey "(current)"; the highlighted row
    has a gold "❯".
(b) "Choose a model": 5 model specs, one marked "(current)".
(c) "Choose a theme": rows dark, light, ocean, forest, purple, high-contrast, mono, each with a
    small swatch made of five coloured "■" characters in that theme's colours.
Footer hint under each: grey "↑↓ to move · enter to select · esc to cancel".
```

### 09 — Side question while busy (/btw) and queued messages

```
Screen "09 While busy": a turn is streaming (spinner line as in screen 03). Beneath the output, a
live area of a few rows that sits above the input: a grey "  ⧗ Queued: also log blocked attempts"
line, then a side answer: gold "  ✻ btw " + ivory "what does express-rate-limit default to?" and two
grey wrapped answer lines. The input rule and status line stay at the bottom.
```

### 10 — Errors, limits and notices

```
Screen "10 States": a single tall screen showing, stacked with blank lines between them:
(a) a failed tool: "⏺ Bash(npm test)" then red "  ⎿  Exit code 1" and two grey output lines;
(b) an API error: red "  ⎿  Error: 429 Too Many Requests · retrying in 8s" with a grey countdown;
(c) the end-of-turn summary with a red "38/40 req/min" at its end;
(d) an interrupted turn: grey "  ⎿  Interrupted · what should h-chat do instead?";
(e) at the top-right, above the input rule, a right-aligned notice: green "✔ Update installed"
    + grey " · Restart to update";
(f) the UltraCode status line: bold red "⏵⏵⏵ UltraCode on" + grey " · nothing asks · /mode to change".
```

### 11 — Light theme check

```
Screen "11 Light": repeat screen 02 on a light terminal: background #FAF8F2, text #14213D,
accent #8A6C22, grey #5B6478, green #3E7A2A, red #B03030, plan #1F6F6F, user bar #E4E0D4.
Same layout, same glyphs. Check that every colour pair still reads clearly.
```

---

## If Stitch drifts

- It adds buttons, cards or icons → reply: "Remove every web UI element. Only monospace text on the character grid, as a terminal would print it."
- It changes the colours → paste the palette block from the master prompt again.
- Text gets too small to read → "Keep 100 columns at 14 px JetBrains Mono; let the window be taller instead."
