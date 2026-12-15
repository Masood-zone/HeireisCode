---
name: git-workflow
description: Use for git tasks — committing, branching, writing commit messages, resolving merge conflicts, undoing mistakes, or preparing a pull request.
---

# Git workflow

## Before anything
- `git status` and `git branch --show-current`. Know what's staged, unstaged and untracked.
- Never commit `.env`, keys, credentials, or large build output. Check `.gitignore`.

## Commits
- Only commit when the user asks. On `main`/`master`, create a branch first: `git switch -c <type>/<short-name>`.
- Stage specific files (`git add path ...`), not `git add -A`, unless the user wants everything.
- Message: imperative summary ≤ 72 chars, blank line, then why (not what) if needed.
  `fix: handle empty cart in checkout total`

## Safe vs destructive
| Safe | Ask first |
|---|---|
| status, diff, log, branch, switch, stash, commit | reset --hard, push --force, clean -fd, rebase of pushed commits, branch -D, checkout -- <file> |

Before a destructive command, say what will be lost and get a yes. Prefer `git stash` or a backup branch.

## Merge conflicts
1. `git status` to list conflicted files.
2. Read each conflict, understand both sides, combine intentionally (don't just pick "ours").
3. Remove all markers (`<<<<<<<`, `=======`, `>>>>>>>`), run the tests, then `git add` and continue.

## Undo recipes
- Unstage: `git restore --staged <file>`
- Amend last (unpushed) commit message: `git commit --amend -m "..."`
- Undo last commit, keep changes: `git reset --soft HEAD~1`
- Revert a pushed commit: `git revert <sha>`
