# HeireisChat in VS Code

HeireisChat runs in VS Code's integrated terminal. These two snippets give you a one-key launcher.

## 1. Task (per project or global)

Copy `tasks.json` into your project's `.vscode/` folder (or merge its `tasks` entry into an existing one).
To have it in every project, add the same task to your user tasks: **Terminal → Configure Tasks… → Open User Tasks**.

Run it with **Terminal → Run Task… → HeireisChat**.

## 2. Keyboard shortcut

Open **Preferences: Open Keyboard Shortcuts (JSON)** and add the entries from `keybindings.json`:

| Keys | Does |
|---|---|
| `Ctrl+Esc` (`Cmd+Esc` on macOS) | open HeireisChat in a terminal panel |
| `Ctrl+Shift+Esc` | continue the last conversation (`h-chat -c`) |

## Mention files

Inside HeireisChat, type `@path/to/file` or `@path/to/file#L10-40` to attach a file or a range of lines to your message.
