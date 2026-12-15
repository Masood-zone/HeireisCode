# backend/ + frontend/ in one repository

```
project/
  backend/            ← its own package.json, tsconfig, .env, .env.example, .gitignore
  frontend/           ← same
  package.json        ← optional root scripts: "dev": "pnpm -r --parallel dev"
  pnpm-workspace.yaml ← packages: [backend, frontend]
  README.md           ← what it is, how to install, run both sides, env vars per side
  HEIREIS.md          ← structure of BOTH sides + commands (keep it current)
  .gitignore          ← node_modules, dist, .next, *.log, .env, generated/
```

## Rules
- One lockfile at the root when using a pnpm workspace; delete per-package lockfiles.
- Shared types: either duplicate small types in each side's `types/` or add a `packages/shared`
  workspace package. Never import across `../backend` from the frontend.
- Logs (`server.log`, `*.err.log`) and agent/editor scratch folders are not project source: git-ignore them.
- The repo should be a git repository; suggest `git init` if it isn't one.
