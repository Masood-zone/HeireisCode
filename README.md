<p align="center"><img src="assets/logo.svg" alt="HeireisChat" width="360"></p>

# HeireisCode

`h-chat`: an AI coding agent for your terminal.

## Setup (5 minutes)

**1. Install Node.js 22** from <https://nodejs.org>, then install pnpm:

```bash
npm install -g pnpm
pnpm setup
```

Close the terminal and open a new one.

**2. Get the code:**

```bash
git clone https://github.com/masood-zone/HeireisCode.git
cd HeireisCode
pnpm install
```

**3. Make `h-chat` a command:**

```bash
pnpm add -g "link:$(pwd)"
```

**4. Add your API key.** Get a free one at <https://build.nvidia.com> (sign in → open any model → **Get API Key**). Then create the file `~/.heireischat/.env` (on Windows: `C:\Users\<you>\.heireischat\.env`) containing:

```
NVIDIA_API_KEY=nvapi-your-key-here
```

**5. Run it** inside any project:

```bash
cd my-project
h-chat
```

## Everyday use

| Do this | To |
|---|---|
| `h-chat` | start chatting in the current folder |
| `h-chat -c` | continue your last conversation |
| `h-chat resume` | pick an older conversation |
| type `/` | see all commands |
| `Esc` | stop the current answer |

## Update

```bash
cd HeireisCode
git pull
pnpm install
```

The full guide (providers, skills, hooks, scripting) is in [docs/GUIDE.md](docs/GUIDE.md).
