---
name: code-review
description: Use when asked to review code, a diff, a pull request or a file for bugs, security issues or quality. Gives a prioritized checklist and a findings format.
---

# Code review

## Get the change
- Uncommitted work: `git diff` and `git diff --staged`. A branch: `git diff main...HEAD`. A file: read it whole.
- Read enough surrounding code to understand callers and data flow before judging.

## Check, in priority order
1. **Correctness** — logic errors, wrong conditions, off-by-one, unhandled null/undefined, missing `await`, broken error handling, race conditions.
2. **Security** — injection (SQL, shell, HTML/XSS), secrets in code, missing auth/permission checks, unsafe file paths (path traversal), unvalidated input, insecure defaults.
3. **Data safety** — migrations that lose data, destructive operations without confirmation, wrong transaction boundaries.
4. **Performance** — N+1 queries, work inside loops that could be hoisted, unbounded memory/results.
5. **Maintainability** — duplication of existing helpers, unclear names, dead code, missing tests for new behaviour.

## Report format
For each finding:
```
[severity: bug | security | perf | nit]  path/to/file.ext:LINE
What is wrong, and the concrete input/state that triggers it.
Suggested fix (code if short).
```
- Most severe first. Only report things you can point to in the code; mark guesses as "possible".
- End with a one-line overall verdict. Don't pad with praise or generic advice.
- Don't change files during a review unless the user asks for fixes.
