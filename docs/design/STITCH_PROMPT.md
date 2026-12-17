# HieriesCode: Stitch design prompts (light mode)

**HieriesCode** is one app with two builds that share this design: the web app (served on your
own machine by the `h-chat` CLI) and the desktop app (Electron). The screens below show the web
app; screen 12 shows the same app in its desktop window. The only visible difference is the
window frame. (The terminal tool itself keeps its own name, HieriesChat CLI.)

How to use this file:

1. In Google Stitch, start a new **Web** project (desktop, 1440 × 900).
2. Upload the logo first: page 2 of `docs/HieriesChat logo concepts.pdf` (the halo H with line
   wings), exported as PNG. Tell Stitch it is the official logo.
3. Paste the **Master prompt**. It sets the style for every screen.
4. Paste the **screen prompts** one at a time, in order, in the same project.
5. Export every screen as PNG (and HTML/Figma if offered) into `docs/design/screens/`, named
   `01-home.png`, `02-session.png` and so on.
6. Give those screens and [OPUS_BRIEF.md](OPUS_BRIEF.md) to Opus.

---

## Master prompt (paste first)

```
Design "HieriesCode", a light-mode web app for working with an AI coding agent on a project
on your computer. It is the visual home of h-chat, an agent that reads and edits files, runs
commands and searches the web, and always asks before it does anything risky. Think of the
calm, focused feel of the Claude Code desktop app or Linear: a quiet tool for serious work.
This is NOT a terminal and must not look like one: no black windows, no monospace body text,
no ASCII art. Monospace is used only for code, file paths and commands.

Light mode is the main look. The app should feel warm, bright and premium, like good paper.
The same screens will also ship as the HieriesCode desktop app, so design it as an
app window, not a marketing site: no hero banners, no footers, no stock imagery.

Brand
- Logo: the uploaded halo H: two rounded vertical bars with a gold halo threaded through them
  and three swept gold strokes as wings on each side. On light backgrounds draw the bars in
  Deep Navy #14213D and the halo and wings in Muted Gold #B8963E. Below 32 px show only the H
  and halo, no wings.
- Wordmark: "Hieries" in Deep Navy + "Code" in Muted Gold, geometric sans (Space Grotesk, bold).

Colour tokens (use exactly these)
- app background      #FBF9F4   warm off-white
- sidebar             #F5F1E6   ivory
- surface / cards     #FFFFFF
- border              #E6E0D0   hairline, 1 px
- text                #14213D   deep navy (headings, body)
- text muted          #5B6478   secondary text
- text faint          #8A93A8   timestamps, hints, placeholders
- gold                #B8963E   logo, icons, focus ring, small highlights
- gold text           #8A6C22   gold used for text and links (readable on white)
- gold tint           #FBF3DC   selected rows, highlighted chips
- primary button      #14213D background, #F5F1E6 text
- success  #3E7A2A  (tint #E8F3E1)    danger  #B03030  (tint #F8E3E1)
- plan teal #1F6F6F (tint #E3F1F0)    used only for plan mode
- code block background #F7F4EC; diff added row #E8F3E1; removed row #F8E3E1

Type
- UI: Inter. Body 14 px / 22 px line height. Labels 12–13 px. Session title 16 px semibold.
- Headings and the wordmark: Space Grotesk.
- Code, paths, commands: JetBrains Mono 13 px.

Shape and spacing
- 8 px spacing grid. Cards radius 12 px, controls radius 8 px, pills fully rounded.
- Hairline borders instead of heavy shadows; at most one soft shadow, on the composer
  (0 4 24 rgba(20,33,61,0.06)).
- Icons: Lucide-style outline icons, 1.5 px stroke, 16–18 px, in text-muted.

App layout (every screen after the home screen uses it)
- Left sidebar 264 px, ivory: logo + wordmark at the top, a "New session" button, the current
  project with a switcher, the session list grouped "Today", "Yesterday", "Earlier" (title +
  faint time), and at the bottom Settings and the user's initials.
- Main column: a slim top bar (session title, project path chip in mono, git branch chip,
  a toggle for the right panel), then the conversation in a centred column max 760 px wide,
  then the composer docked at the bottom.
- Optional right panel 400 px (Changes, Plan, Files) that slides in.

The composer (the heart of the app)
- A white card with a 1 px border and the soft shadow, radius 16 px, full width of the
  conversation column. A multi-line text field ("Ask h-chat to build, fix or explain…").
- A bottom row inside it: left side an "@" attach button, a permission-mode pill and a model
  pill; right side a small context ring (how full the conversation is) and a round navy send
  button with an arrow. While the agent works, the send button becomes a square stop button.
- Permission-mode pill colours: Auto = success green dot, Manual = gold dot, Plan = teal dot,
  UltraCode = danger red dot with red text. Shortcut hint "Shift+Tab" in faint text on hover.

How the agent's work appears in the conversation
- The user's message: a block with ivory #F5F1E6 background, radius 12 px, navy text.
- The agent's prose: plain text on the page, no bubble, with proper Markdown (headings,
  lists, inline code with #F7F4EC background, code blocks with a copy button).
- Each tool call is one compact row, not a card: an outline icon, a verb in medium weight
  ("Read", "Edited", "Ran", "Searched", "Fetched"), the target in mono, and on the right a
  faint result summary ("142 lines", "+6 −1", "14 passed") with a chevron to expand.
  Consecutive reads and searches fold into one row: "Explored 4 files and 2 searches".
- Thinking shows as one faint row "Thought for 6s" with a chevron.
- Colour means status only: green for success, red for failure, teal for plan mode, gold for
  the brand and for things waiting on the user. Everything else stays navy and greys.
```

---

## Screen prompts (one at a time)

### 01 — Home / new session

```
Screen "01 Home": what you see when you open HieriesCode with no session open.
Sidebar as in the master layout, with a short session list. The main area is mostly empty
warm off-white. Centred, a little above the middle: the halo H logo at 56 px, then
"What should we build in acme-api?" in Space Grotesk 28 px navy, then the composer
(wider here, 720 px). Under the composer, a row of three quiet suggestion chips
("Explain this codebase", "Find and fix a bug", "Write tests for…") with ivory backgrounds.
Under that, a small "Recent projects" list: three rows, each a folder icon, the project
name, the path in faint mono, and the last-opened time; plus "Open another folder…".
Top-right of the main area, the model pill "Kimi K3.1 Pro · NVIDIA".
```

### 02 — Session in progress (the most important screen)

```
Screen "02 Session": a finished turn in a session titled "Rate limiting for login".
Top bar: title, chip "~/projects/acme-api" in mono, branch chip "feature/rate-limit".
Conversation, top to bottom:
1. User message block: "Add rate limiting to the /login route and write a test for it."
2. "Thought for 6s" faint collapsed row.
3. Folded row: "Explored 3 files and 1 search" (collapsed).
4. Row: pencil icon, "Edited", "src/routes/auth.ts", right side "+6 −1" (green/red numbers),
   EXPANDED below it into a diff card: header with the file path in mono and a copy-path icon,
   then 10 code lines with faint line numbers, removed lines on #F8E3E1 with "−",
   added lines on #E8F3E1 with "+".
5. Row: terminal icon, "Ran", "npm test -- auth", right side a green check and "14 passed".
6. The agent's answer: two short paragraphs and a 3-item bullet list with inline code.
7. A faint turn footer: "41s · 18.4k in · 2.1k out · 7 requests".
Composer at the bottom, empty, mode pill "Auto", model pill "Kimi K3.1 Pro",
context ring at 23% with tooltip "59k of 256k tokens".
```

### 03 — Agent at work

```
Screen "03 Working": same session, but the agent is mid-turn.
Last rows of the conversation: a row "Reading src/middleware/index.ts" with a small animated
gold halo icon instead of a check. Under the conversation, above the composer, a slim status
strip: the gold halo glyph gently pulsing, "Pondering…", faint "18s · 640 tokens", and on the
right "Esc to stop".
A small floating "Tasks" card pinned top-right of the conversation column: a checklist
"Read the auth routes" (checked, struck through, faint), "Add limiter middleware" (current,
bold, with a small spinner), "Write the test" (unchecked).
In the composer the user is typing a follow-up: "also log blocked attempts", and the send
button shows "Queue" with a small badge, because the agent is still working.
The stop button (square, navy outline) sits next to it.
```

### 04 — Permission request

```
Screen "04 Permission": the agent asks before running a risky command. The composer is
replaced by an approval card docked at the bottom of the conversation column: white card,
radius 12 px, a 3 px Muted Gold left edge, a shield icon in gold.
Title: "Allow h-chat to run this command?"
A code block with "rm -rf dist && npm run build".
One muted line: "This deletes files, so Auto mode asks first."
Three buttons in a row: primary navy "Allow once", secondary outlined "Don't ask again
for commands this session", and a quiet text button "Deny and say what to do" with a
small text field that appears when chosen. Keyboard hints in faint text on each:
"1", "2", "Esc". Everything else on the screen is slightly dimmed.
```

### 05 — Plan mode and plan approval

```
Screen "05 Plan": the session is in plan mode. The mode pill in the composer area is teal
"Plan · read-only", and a thin teal bar across the top of the conversation says
"Plan mode: h-chat is exploring read-only. Nothing will change until you approve a plan."
The latest message is a plan card: white, radius 12 px, teal 3 px left edge, header
"Proposed plan" in Space Grotesk with a teal map icon, then a rendered Markdown plan:
heading "Add rate limiting to /login", four numbered steps with file paths in inline code,
and a "Risks" subsection in muted text.
Card footer buttons: teal primary "Approve and auto-accept edits", outlined
"Approve, ask before each edit", quiet "Keep planning". On the right panel (open), a "Plan"
tab shows the same plan as a checklist with a "Open plan file" link in gold text.
```

### 06 — Slash commands

```
Screen "06 Commands": the user has typed "/mo" in the composer. A popover rises above the
composer, white, radius 12 px, hairline border, 480 px wide, max 6 rows. Each row: the
command in mono navy with the typed letters bolded, and a muted description:
"/model  Pick or set the model", "/models  Browse a provider's models",
"/mode  Permission mode: auto, manual, plan or UltraCode", "/memory  Show or add memory notes".
The first row is highlighted with the gold tint #FBF3DC. Footer of the popover in faint text:
"↑↓ to move · Tab to complete · Enter to run · Esc to close".
```

### 07 — Attach files with @

```
Screen "07 Attach": the user typed "fix the bug in @src/ro" in the composer. A popover lists
matching files and folders: a file or folder icon, the path in mono with the matched part
bolded, and on the right faint "142 lines" or "folder". First row highlighted.
Also show, already in the composer above the text, two attachment chips:
"src/routes/auth.ts" and "src/app.ts · L12–40", each ivory with a small × to remove.
```

### 08 — Review changes panel

```
Screen "08 Changes": the right panel is open on its "Changes" tab after a turn.
Panel header: "3 files changed · +48 −7", and a quiet "Revert all" text button in danger red.
A list of files, each a row with a file icon, the path in mono, and "+31 −2" counts.
The first file is expanded into a unified diff (same diff colours as screen 02).
Each file row has hover actions: "Open in editor" and "Revert file".
The conversation stays visible on the left, narrowed.
```

### 09 — Settings

```
Screen "09 Settings": a settings page in the main area with a left sub-navigation:
General, Models & providers, Permissions, Skills, Appearance.
Show "Models & providers": a default-model select ("Kimi K3.1 Pro · NVIDIA"), then a list of
providers as rows (NVIDIA NIM, Groq, OpenRouter, Ollama…), each with its logo-free name,
a status pill "Key set" (success tint) or "No key" (faint), and the env variable name in mono
(e.g. NVIDIA_API_KEY). Keys are never shown or typed here; a helper line says
"Keys are read from your .env file or HieriesVault."
Below, "Thinking: show the model's reasoning" toggle and a "Requests per minute" field.
Calm, form-like, lots of white space, section titles in Space Grotesk.
```

### 10 — States and edge cases

```
Screen "10 States": a single tall board showing these stacked, labelled in small faint captions:
(a) a failed command row: red x icon, "Ran", "npm test", "Exit code 1", expanded to 4 lines of
    output in a code block with a red-tinted header;
(b) a rate-limit banner above the composer: gold tint, "Rate limited by NVIDIA · retrying in 8s"
    with a thin progress bar counting down;
(c) an interrupted turn: faint row "Stopped by you" and a muted prompt "What should h-chat do
    instead?";
(d) a disconnected banner: danger tint, "Lost connection to h-chat on this computer.
    Reconnecting…" with a "Retry" button;
(e) the UltraCode warning: composer mode pill in red "UltraCode", and a red-tinted strip
    "UltraCode: nothing asks for permission, including file deletes and .env files.";
(f) an "Update available · Restart to update" toast, bottom-right, white with a gold dot.
```

### 11 — Narrow window

```
Screen "11 Narrow": screen 02 at 1024 × 768. The sidebar collapses to a 56 px icon rail
(logo mark without wings, new-session icon, sessions icon, settings icon). The conversation
column fills the remaining width with 24 px side padding. The right panel opens as an
overlay instead of pushing content.
```

### 12 — HieriesCode desktop window

```
Screen "12 Desktop": screen 02 as the "HieriesCode" desktop app on Windows 11, 1440 × 900.
No browser chrome. The app draws its own title bar, 40 px tall, ivory #F5F1E6, merged with
the top of the sidebar: on the left the small halo H mark (no wings) and the wordmark
"Hieries" navy + "Code" Muted Gold; in the middle the session title in muted text, which is
also the drag area; on the right the native minimise, maximise and close buttons in the
Windows style, on the same ivory background. Everything else is identical to screen 02.
Also show, as a small inset in the corner of the canvas, the macOS version of the same title
bar: traffic-light buttons on the left, then the mark and wordmark.
```

---

## If Stitch drifts

- It goes dark or terminal-like → "Light mode only. Warm off-white #FBF9F4 background, navy text. No black windows, no monospace body text."
- It makes the gold text hard to read → "Use #8A6C22 for gold text and #B8963E only for icons and the logo."
- It adds marketing elements → "This is an app window: no hero, no footer, no illustrations."
- It puts tool calls in big cards → "Tool calls are compact single rows with a chevron; only expanded diffs and code are cards."
- It renames the product → "The app is called HieriesCode: wordmark 'Hieries' in navy + 'Code' in Muted Gold, on every screen."
- The logo changes → "Use the uploaded halo H exactly: navy bars, gold halo and three gold wing strokes per side."
