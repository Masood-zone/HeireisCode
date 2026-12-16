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

**4. Log in** with your API key:

```bash
h-chat login        # paste your NVIDIA API key (starts with nvapi-)
```

No key yet? Get a free one at <https://build.nvidia.com> (sign in → open any model → **Get API Key**). The key is checked and saved to `~/.heireischat/config.json`, readable only by you. `h-chat whoami` shows where you are logged in; `h-chat logout` forgets the key.

<details><summary>Working on HeireisChat itself?</summary>

A git checkout also reads `.env` files, so `hvault pull` in this folder (after `npm install -g heireisvault-cli` and `hvault login`) still works. The published package ignores `.env` files: there, `h-chat login` is the only way in (or a real `NVIDIA_API_KEY` environment variable on CI).
</details>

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
| `Shift+Tab` or `/mode` | switch permission mode: **Auto** (default; risky commands ask), **Manual** (everything asks), **Plan** (read-only until you approve a plan), **UltraCode** (nothing asks) |
| `/plan <task>` | plan first: it explores read-only, shows you a plan, and only starts changing files once you approve it |
| `h-chat skills add "<npx claude-code-templates … --skill a,b>"` | install skills from the claude-code-templates catalog |
| `Esc` | stop the current answer |

## Update

```bash
cd HeireisCode
git pull
pnpm install
hvault pull         # if your keys changed
```

To change a key for every machine: `hvault set NVIDIA_API_KEY=nvapi-...`, then `hvault pull` on each machine.

The full guide (providers, permission modes, skills, hooks, scripting) is in [docs/GUIDE.md](docs/GUIDE.md).
