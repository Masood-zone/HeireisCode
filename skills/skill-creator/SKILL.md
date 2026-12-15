---
name: skill-creator
description: Use when the user wants to create, improve or package a new skill (a reusable playbook for HeireisChat), or asks you to "remember how to do X" as a repeatable process.
---

# Creating a skill

A skill is a folder with a `SKILL.md` file. HeireisChat lists every skill's `name` and `description` in its system prompt and loads the full file only when a task matches. So the description decides WHEN it's used, and the body decides HOW.

## Where to put it
- Project skill (shared with the repo): `.heireischat/skills/<name>/SKILL.md`
- Personal skill (all projects): `~/.heireischat/skills/<name>/SKILL.md`
Use lowercase-kebab-case names. Ask which one if it's unclear; default to the project.

## SKILL.md format
```markdown
---
name: <name>
description: Use when <situations/keywords that should trigger it>. <What it gives, in one clause>.
---

# <Title>

## When to use
## Steps            ← numbered, concrete, imperative
## Rules / pitfalls ← the non-obvious things that go wrong
## Checklist before finishing
```

## Writing guidelines
- The description must name triggers the user would actually say ("landing page", "flaky test", "deploy").
- Keep SKILL.md under ~150 lines. Put long references, examples or templates in other files in the folder (e.g. `reference.md`, `templates/component.tsx`) and say in SKILL.md exactly when to read them.
- Prefer specific commands, file paths and checklists over general advice.
- Scripts can live in `scripts/`; tell the model the exact command to run them.
- Don't duplicate what the base system prompt already says.

## After creating
- Tell the user the path and how to invoke it: automatically, or with `/<name> <task>`.
- Suggest testing it with a realistic prompt.
