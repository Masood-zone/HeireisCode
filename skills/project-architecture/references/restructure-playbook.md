# Restructure playbook: improving an existing project

Use this when the user says improve, refactor, clean up, organize, restructure, "make it better",
or "fix the architecture". The goal is a codebase that matches the reference layouts, works exactly
as before, and documents itself.

## 1. Survey (read before you change anything)
- `list_dir` with `depth: 4` on the project root, then on each package (`backend/`, `frontend/`).
- Read HIERIES.md / AGENTS.md / README.md, every `package.json`, `tsconfig.json`, and framework config
  (`next.config.*`, `vite.config.*`, `prisma.config.ts` / `schema.prisma`).
- Read the entry points (server.ts/app.ts, app/layout.tsx, main.tsx) and one full feature end to end.
- Check if it's a git repo (`git status`). If it is, note uncommitted work; don't mix it with your moves.

## 2. Diagnose: write a concrete list
Put each problem as `path → problem → fix`. Look for:
- **Duplicates:** two generated clients (e.g. `generated/prisma` and `prisma/generated/prisma`), two API
  clients, two auth setups. Find which one is imported (`search`), keep it, delete the other.
- **Misplaced folders:** infra (`lib/`, `config/`) outside `src/`; components inside `app/` that aren't
  routes; stores split between `store/` and `stores/`.
- **Catch-all files:** `lib/types.ts`, `lib/api.ts`, `utils.ts` with 20 unrelated helpers, one 400-line
  page. Split by feature.
- **Layer leaks:** DB queries in controllers or route handlers, fetch/axios in components, business
  rules in routes.
- **Inconsistency:** mixed naming (`blog.controller.ts` beside `comment-controller.ts`), a module missing
  the file every other module has (e.g. no `tag.schema.ts`), PascalCase file names among kebab-case ones.
- **Leftovers:** empty or legacy folders, default boilerplate (create-next-app `page.tsx`, unused SVGs),
  commented-out code, unused dependencies.
- **Hygiene:** `*.log` files, missing `.gitignore` entries, `.env` without `.env.example`, generated code
  committed, missing README or scripts (`dev`, `build`, `typecheck`, `lint`).
- **Docs out of date:** HIERIES.md / AGENTS.md describing folders that no longer exist.

## 3. Plan
- Make a todo_write list: one item per change group (e.g. "Move backend/lib into backend/src/lib and fix
  imports"), ending with "Type-check / build" and "Update HIERIES.md".
- If a change alters behaviour or public URLs, or deletes something that might be in use, ask first.
  Pure moves, renames, splits and deleting verified duplicates don't need asking.

## 4. Change: one group at a time
- Move with `move_file` (it creates folders and lists files that still import the old path). Then fix
  every listed import with `edit_file`, and `search` again for the old path until nothing is left.
- Update path aliases (`tsconfig` `paths`, `@/` imports), config file references (`prisma` output,
  `package.json` scripts, `components.json`) when you move what they point to.
- Splitting a file: create the new files, move the code, re-export nothing temporary; update importers.
- Delete leftovers only after `search` proves nothing references them. Use `run_command` to remove
  (`Remove-Item` / `rm`); deletions ask the user in Auto mode, which is expected.
- Keep behaviour identical: same routes, same response shapes, same env variable names.

## 5. Verify
- Run what the project has: `pnpm exec tsc --noEmit` (per package), `pnpm lint`, `pnpm build`, tests.
  Fix every error you introduced. If a check can't run (no DB, no script), say so; never claim it passed.
- `search` once more for old paths and for imports of deleted files.

## 6. Document and report
- Update HIERIES.md (or AGENTS.md) "Project structure" section to match the new tree; add commands
  that now exist.
- Final message: what moved where (short list), what was deleted and why, what checks ran and their
  result, and anything you left for the user to decide.
