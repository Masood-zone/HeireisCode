# HeireisChat in JetBrains IDEs (IntelliJ, WebStorm, PyCharm, …)

HeireisChat runs in the IDE's built-in terminal. Pick either option.

## Option A: Run configuration (recommended)

1. Copy `HeireisChat.run.xml` into your project's `.run/` folder (create it if needed).
2. The IDE picks it up automatically: choose **HeireisChat** in the run-configuration dropdown and press Run.

It's a *Shell Script* configuration with **Execute in the terminal** turned on, so HeireisChat gets a real interactive terminal. It starts in the project folder.

On Windows, if the IDE can't find `h-chat`, change the script text to `h-chat.cmd`, or use the full path from `where h-chat`.

## Option B: Terminal tab

Open **View → Tool Windows → Terminal** and run `h-chat`.
To skip typing, set **Settings → Tools → Terminal → Shell path** to a shell profile that starts it, or just use ↑ to repeat.

## Mention files

Inside HeireisChat, type `@path/to/file` or `@path/to/file#L10-40` to attach a file or a range of lines to your message.
