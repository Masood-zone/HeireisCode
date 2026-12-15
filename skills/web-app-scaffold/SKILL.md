---
name: web-app-scaffold
description: Use when creating a new web app or site from scratch (plain HTML/CSS/JS, Vite + React, or a small Node/Express backend). Covers project structure, which files to create, and how to verify it runs.
---

# Web app scaffold

## Pick the smallest stack that fits
| Need | Stack |
|---|---|
| Static page, no build | `index.html` + `styles.css` + `script.js` |
| Interactive SPA | Vite + React (`npm create vite@latest <name> -- --template react`) |
| Needs a server/API | Node + Express (`server.js`), static files in `public/` |
| Full-stack with routing/SSR | Next.js (`npx create-next-app@latest`) |

Ask the user only if the choice really matters; otherwise pick and say why in one line.

## Plain HTML structure
```
project/
  index.html     ← links styles.css and script.js with relative paths
  styles.css     ← CSS variables at :root, mobile-first media queries
  script.js      ← loaded with <script src="script.js" defer>
  assets/        ← images, icons
```

For anything bigger than a static page, load the **project-architecture** skill too and follow its
layout for the chosen stack (Next.js App Router, Express API, React client, backend+frontend monorepo).

## Rules
1. Create EVERY file that another file references (stylesheets, scripts, images, imported modules). Check this at the end.
2. Large files: write the first ~200 lines with write_file, then append_file the rest.
3. Prefer scaffolding commands (`npm create vite@latest`) over hand-writing config files; run them non-interactively (`--template`, `-y`).
4. Add a `README.md` with: what it is, how to install, how to run.
5. Add `.gitignore` (`node_modules/`, `dist/`, `.env`) for Node projects.
6. Never put API keys in front-end code; use a `.env` read by the server.

## Verify
- Node projects: run `npm install`, then `npm run build` (or start the dev server briefly) and read the output for errors.
- Plain HTML: re-read index.html and confirm every `href`/`src` points to a file that exists.
- If the frontend-design skill applies, follow it for the look.
