# HieriesCode: Stitch design prompts — round 2 (interaction screens)

These eight screens extend the original set in [STITCH_PROMPT.md](STITCH_PROMPT.md). They cover
the next round of updates: message editing, ↑ history recall, jump-to-latest, collapsible
sidebar sections, mouse support, a dedicated Skills settings page, per-session draft
persistence, and Markdown in the composer — plus the app rename from HeireisCode to
**HieriesCode** (the logo stays the same).

How to use this file:

1. In the **same Stitch project** as the original screens (or a new Web project, desktop
   1440 × 900), paste the **Master prompt v2** below first — it replaces the master prompt in
   `STITCH_PROMPT.md` and renames the app from HeireisCode to **HieriesCode**.
2. Paste the screen prompts **one at a time**, in order.
3. Export every screen as PNG (and HTML if offered) into `docs/design/screens/`, named
   `21_message_editing/`, `22_history_recall/`, and so on — one folder per screen, matching
   the existing `01_home_new_session/` … `20_more_states/` pattern.

---

## Master prompt v2 (paste first — replaces the round-1 master prompt)

```
Design "HieriesCode", a light-mode web app for working with an AI coding agent on a project
on your computer. IMPORTANT RENAME: the app was previously called "HeireisCode" — every
screen, wordmark, title and label now reads "HieriesCode" (H-i-e-r-i-e-s-C-o-d-e). The logo
itself does NOT change: it is still the halo H. It is the visual home of h-chat, an agent
that reads and edits files, runs commands and searches the web, and always asks before it
does anything risky. Think of the calm, focused feel of the Claude Code desktop app or
Linear: a quiet tool for serious work. This is NOT a terminal and must not look like one:
no black windows, no monospace body text, no ASCII art. Monospace is used only for code,
file paths and commands.

Light mode is the main look. The app should feel warm, bright and premium, like good paper.
The same screens will also ship as the HieriesCode desktop app, so design it as an app
window, not a marketing site: no hero banners, no footers, no stock imagery.

Brand
- Logo: the uploaded halo H: two rounded vertical bars with a gold halo threaded through
  them and three swept gold strokes as wings on each side. The logo is unchanged by the
  rename. On light backgrounds draw the bars in Deep Navy #14213D and the halo and wings in
  Muted Gold #B8963E. Below 32 px show only the H and halo, no wings.
- Wordmark: "Hieries" in Deep Navy + "Code" in Muted Gold, geometric sans (Space Grotesk,
  bold). Spell it exactly "HieriesCode" — never "HeireisCode".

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
- Left sidebar 264 px, ivory: logo + "HieriesCode" wordmark at the top, a "New session"
  button, the current project with a switcher, the session list grouped "Today",
  "Yesterday", "Earlier" (title + faint time), and at the bottom Settings and the user's
  initials.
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

> If Stitch still shows the old name on any screen, reply:
> "The app is called HieriesCode: wordmark 'Hieries' in navy + 'Code' in Muted Gold, spelled
> H-i-e-r-i-e-s. The name HeireisCode no longer exists. The logo (halo H) stays exactly the
> same."

> Note: a Skills screen already exists at `screens/19_skills/`. Screen 26 below is the
> **settings-page version** of it — a full page inside Settings sub-navigation, not a panel.
> If 19 already covers what you want, skip 26.

---

### 21 — Editing a sent message

```
Screen "21 Message editing": the session "Rate limiting for login" from screen 02, scrolled so
the FIRST user message is visible. That user message block (ivory #F5F1E6, radius 12 px) is
now in EDIT mode: it becomes a white composer-style card with a 1 px border and the soft
composer shadow, radius 16 px, containing the text "Add rate limiting to the /login route and
write a test for it." with a text cursor at the end. Below the text, inside the same card, a
row with two buttons on the right: primary navy "Send edit" and secondary outlined "Cancel".
A faint line above the buttons: "Sending an edit will rewind the conversation to this point
and continue from here." Everything BELOW this message in the conversation is dimmed to 40%
opacity to show it will be replaced. The normal composer at the bottom is disabled and dimmed.
No other changes to the screen.
```

### 22 — Up-arrow history recall

```
Screen "22 History recall": the same session. The composer at the bottom is focused and now
contains a RECALLED message: the full text of a previously sent user message, "also log
blocked attempts", selected as plain text with the cursor at the end. Directly above the
composer, a slim floating hint bar in white with a hairline border, radius 8 px: a small
history clock icon in muted gold, then "Editing your last message · ↑ for older" in faint
12 px text, and on the right a faint keyboard hint "Esc to clear". The conversation above is
unchanged and fully visible. This shows the moment after pressing the up arrow in an empty
composer: the last sent message is pulled back into the textbox for editing.
```

### 23 — Jump to latest

```
Screen "23 Jump to latest": the session is scrolled UP, mid-conversation, so the newest
messages are off-screen below. The conversation column shows tool rows and part of the
agent's answer cut off at the bottom edge. Floating above the composer, centred in the
conversation column: a pill button, white background, hairline border #E6E0D0, fully rounded,
soft shadow, containing a down-arrow icon in navy and the text "Jump to latest" in Inter 13 px
semibold navy. On its left, attached to the same pill row, a small gold-tint #FBF3DC chip with
a gold dot and the text "3 new messages" in #8A6C22. The composer stays docked at the bottom,
empty. Nothing else changes.
```

### 24 — Collapsible sidebar sections

```
Screen "24 Sidebar sections": the full app layout from screen 02, but the focus is the LEFT
SIDEBAR, shown in full detail. The session list is grouped into three collapsible sections:
"Today", "Yesterday" and "Earlier". Each section header is a row: a small chevron icon
(pointing down when expanded, right when collapsed), the section name in 12 px uppercase
letter-spaced faint text, and a faint count badge on the right ("4", "2", "11").
"Today" is EXPANDED showing 4 session rows (title + faint time, the active one with gold
tint #FBF3DC background). "Yesterday" is EXPANDED showing 2 rows. "Earlier" is COLLAPSED —
only its header row is visible, no session rows under it. One row in "Today" also shows a
small gold dot on its right edge (a saved draft indicator). Everything else on the screen is
exactly as in screen 02.
```

### 25 — Mouse support: selection and hover

```
Screen "25 Mouse support": the session from screen 02 with the mouse in use. Three things
shown at once:
(a) A block of the agent's prose answer is SELECTED (navy-blue selection highlight over two
paragraphs), and a small floating toolbar sits above the selection: white, radius 8 px,
hairline border, soft shadow, with three icon buttons and labels: "Copy", "Quote" (a quote
icon that would insert the selection into the composer), and "Edit" (pencil icon).
(b) One tool-call row ("Edited src/routes/auth.ts") is in HOVER state: its background is a
very light ivory wash, and on its right, next to the "+6 −1" counts, two small icon buttons
appear: "Copy path" and "Open file".
(c) The composer's "@" attach button and the permission-mode pill show hover states: slightly
darker ivory background, with a small tooltip visible under the mode pill: "Permission mode ·
Shift+Tab to cycle".
The rest of the screen is unchanged.
```

### 26 — Skills settings page

```
Screen "26 Skills settings": the Settings page from screen 09, on its "Skills" tab (the
sub-navigation shows General, Models & providers, Permissions, Skills, Appearance — with
Skills active). Page title "Skills" in Space Grotesk with a faint line under it: "Skills are
playbooks that teach h-chat repeatable workflows. They load automatically when a task
matches." Below, a search field ("Search skills…") and a filter row of pills: "All",
"Project", "Global", "Disabled". Then a list of skill rows, each a white card row with a
hairline border: a sparkles icon in muted gold, the skill name in semibold navy ("brainstorming",
"code-review", "deploy-to-vercel"), a source chip ("Project" or "Global") in faint text, the
folder path in mono 12 px faint, a short one-line description in muted text, and on the right
a toggle switch (on = navy, off = grey). One row ("tailwind-patterns") is toggled OFF and
rendered at 60% opacity. One row is expanded to show detail: "Loaded when: building UI or
restyling pages" and buttons "View file" and "Disable". Footer of the list: a quiet
"+ Add skill from folder…" text button in gold text #8A6C22.
```

### 27 — Draft persistence

```
Screen "27 Draft saved": the session "Rate limiting for login". Two details shown together:
(a) In the LEFT SIDEBAR, the session row for a DIFFERENT session ("Refactor auth middleware")
has a small gold dot on its right edge and, under its title, a single line of faint italic
preview text truncated with an ellipsis: "Draft: can you also add a retry…".
(b) In the MAIN composer, the user returns to that session and their unsent draft is still
there: the textbox contains "can you also add a retry wrapper to the login call?" with the
cursor at the end, and just above the composer's bottom row, a tiny faint line with a small
cloud-check icon: "Draft restored · saved 2h ago". The send button is enabled navy. The
conversation above is unchanged.
```

### 28 — Markdown in the composer

```
Screen "28 Composer markdown": the session from screen 02. The composer card is focused and
contains a multi-line message being written in Markdown. Shown as a SPLIT view inside the
composer card: the left half is the raw text being typed —
"Fix the bug:\n- **rate limiter** resets on restart\n- use `src/middleware/rateLimit.ts`\n```ts\nconst LIMIT = 100\n```"
with syntax-tinted Markdown (the ** bold markers and ` backticks visible in mono, the fenced
code block lines on the #F7F4EC code background). The right half is a live PREVIEW pane
separated by a 1 px vertical hairline: the same content rendered — a bullet list with
"rate limiter" in bold, inline code on #F7F4EC background, and a small code block with
"ts" language label. At the top-right corner of the composer card, a small two-option
segmented control: "Write" (active, navy) and "Preview" (inactive). A faint hint under the
composer: "Markdown supported · Ctrl+Enter to send". Everything else unchanged.
```

---

## If Stitch drifts (same as round 1, plus these)

- It keeps the old name → "The app is called HieriesCode: wordmark 'Hieries' in navy + 'Code'
  in Muted Gold, spelled H-i-e-r-i-e-s, on every screen. The logo stays the same halo H."
- It merges two features into one screen → "One feature per screen. Design only what this
  prompt describes."
- It redesigns the sidebar or composer → "Keep the master layout exactly: 264 px ivory
  sidebar, composer card radius 16 px with the soft shadow. Only change what this prompt says."
- It makes the Skills page a modal or panel → "Skills is a full page inside Settings, with
  the same left sub-navigation as screen 09."
- It draws the draft indicator too loudly → "The draft dot is 6 px, Muted Gold #B8963E, on
  the right edge of the session row. Nothing else."
- It renders the composer preview as a separate window → "The preview is the right half of
  the same composer card, split by a hairline."