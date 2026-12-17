# HieriesChat in VS Code

HieriesChat runs in VS Code's integrated terminal. These two snippets give you a one-key launcher.

## 1. Task (per project or global)

Copy `tasks.json` into your project's `.vscode/` folder (or merge its `tasks` entry into an existing one).
To have it in every project, add the same task to your user tasks: **Terminal → Configure Tasks… → Open User Tasks**.

Run it with **Terminal → Run Task… → HieriesChat**.

## 2. Keyboard shortcut

Open **Preferences: Open Keyboard Shortcuts (JSON)** and add the entries from `keybindings.json`:

| Keys | Does |
|---|---|
| `Ctrl+Esc` (`Cmd+Esc` on macOS) | open HieriesChat in a terminal panel |
| `Ctrl+Shift+Esc` | continue the last conversation (`h-chat -c`) |
| `Shift+Enter` (in the terminal) | new line in your HieriesChat message instead of sending it |

The `Shift+Enter` entry sends `ESC[13;2u` to whatever runs in the terminal. Leave it out if another program in your VS Code terminal needs Shift+Enter for something else; `Ctrl+J` or `\` then Enter also start a new line.

## Mention files

Inside HieriesChat, type `@path/to/file` or `@path/to/file#L10-40` to attach a file or a range of lines to your message.

## Images and files

- Drag a file from the Explorer (hold `Shift` while dropping into the terminal) or paste its path: images become `[Image #1]`, other files `[File #2 name]`.
- `Alt+V` attaches a screenshot or image from the clipboard. VS Code's terminal keeps `Ctrl+V` for pasting text, so use `Alt+V` there.

## Undo

`/undo` puts back the files the last reply changed; `Esc` `Esc` on an empty prompt (or `/rewind`) lets you pick how far back.
