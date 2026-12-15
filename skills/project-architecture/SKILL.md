---
name: project-architecture
description: Use whenever you create a project, add a feature that needs new files or folders, or the user asks to improve, refactor, clean up, organize or restructure a project. Gives the user's preferred folder layouts (Next.js App Router, Express API, React/Vite SPA, backend+frontend monorepo), naming rules, and a step-by-step playbook for reorganizing an existing codebase and verifying it still works.
---

# Project architecture

The user cares a lot about how files and folders are arranged. Good structure here means:
someone opening the repo can guess where any piece of code lives, every feature is laid out
the same way, and each layer does one job. Follow these conventions, which come from the
user's own projects, unless the project already follows a different, consistent convention.

## Core rules (all stacks)
1. **Look before you place.** Before creating a file, run `list_dir` with `depth: 3` on the project
   (and read HEIREIS.md / AGENTS.md / CLAUDE.md / README.md). Put new code where code of the same
   kind already lives. Never invent a second home for something that already has one.
2. **Layers, each with one job:**
   - routes / pages: wiring only (URL → handler/component). No business logic, no database calls.
   - controllers / route handlers: parse and validate input, check auth, call a service, shape the response.
   - services: domain rules and workflows. Throw typed errors (`AppError`), never touch `req`/`res`.
   - repositories / data access (or the Prisma client from `lib/prisma.ts`): queries only.
   - types: shared contracts, one file per feature (`types/blog.ts`), not one giant `types.ts`.
   - lib / config: infrastructure clients (prisma, auth, axios, payment or upload providers, env).
   - utils: small pure helpers (format, parse-id, api-response, api-error).
3. **Group by feature inside each layer.** `services/organizer/programs.ts`, `components/member/...`,
   `services/api/appointments/...`. The same feature name appears in every layer it touches,
   spelled the same way.
4. **Naming:** files and folders in kebab-case (`blog-card.tsx`, `appointment-service.ts`);
   React components PascalCase inside the file; Next.js special files keep their names (`page.tsx`,
   `layout.tsx`, `route.ts`, `error.tsx`, `not-found.tsx`). Pick ONE suffix style per project and keep it:
   `appointment-controller.ts` (dash) or `blog.controller.ts` (dot). Don't mix them.
5. **Plural folders for collections:** `components/`, `services/`, `hooks/`, `stores/`, `types/`,
   `middlewares/` or `middleware/` (whichever the project already uses, consistently).
6. **One source of truth.** Exactly one Prisma client output folder, one API client, one auth
   client, one place for env parsing. Delete stale copies after moving imports to the live one.
7. **Keep generated code out of hand-written folders** and never edit it: e.g. Prisma output in
   `generated/prisma/` (or `app/generated/prisma/`), listed in `.gitignore` if it is regenerated on build.
8. **Root hygiene:** no logs (`*.log`), build output or secrets committed; `.env` is git-ignored and an
   `.env.example` lists every variable with placeholder values; a README says how to install and run.
9. **Small files.** A component or module over ~250 lines, or one doing several jobs, gets split:
   page → `<feature>-content.tsx` + smaller pieces; service → one file per topic.
10. **Barrel files (`index.ts`) only at clear boundaries** (`types/index.ts`, `api/routes/index.ts`),
    not everywhere.

## Stack layouts
Read the matching reference before laying out or restructuring a project (absolute paths are in
the skill folder listed above):
- `references/nextjs-app-router.md`: Next.js full-stack (app/, components/, lib/, services/, types/, prisma/)
- `references/express-api.md`: Express + TypeScript API (layered or feature-module layout)
- `references/react-client.md`: React frontends (Vite SPA or Next.js talking to a separate API) with TanStack Query
- `references/monorepo.md`: `backend/` + `frontend/` in one repo, pnpm workspace
- `references/restructure-playbook.md`: how to improve an existing project's structure safely. **Read it
  whenever the user asks to improve, refactor, clean up, organize or restructure.**

## When the user asks you to "improve" a project
Improving means making real changes, not just listing ideas. Follow `references/restructure-playbook.md`:
survey the whole tree, write down concrete problems (with paths), plan with todo_write, move files with
`move_file`, fix every import, delete dead copies, update the project's docs, then type-check / build /
run tests and report what moved and why.

## Checklist before finishing
- [ ] Every new file sits next to files of the same kind; no new top-level folder without a reason.
- [ ] Names follow the project's casing and suffix style.
- [ ] Routes/pages are thin; logic is in services; types are per feature.
- [ ] No duplicate clients or generated folders; no stale empty folders left behind.
- [ ] All imports resolve: type-check or build passed (say so only if you ran it).
- [ ] HEIREIS.md / AGENTS.md / README describe the structure as it is now.
