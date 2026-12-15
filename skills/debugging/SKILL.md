---
name: debugging
description: Use when something is broken, a test fails, an error or stack trace appears, or behaviour differs from what is expected. A systematic reproduce → isolate → fix → verify process instead of guessing.
---

# Debugging

1. **Reproduce.** Get the exact error: run the failing command/test yourself with run_command. Copy the real message and stack trace. If you can't reproduce it, say so and ask for the exact steps.
2. **Read the evidence.** Start at the top frame of the stack trace that is in the user's code (not node_modules). Read that file around the line. Note the actual vs expected value.
3. **Form one hypothesis.** Write it in one sentence: "X is undefined because Y returns early when Z". Don't change code yet.
4. **Test the hypothesis cheaply.** Add a temporary log, run a one-liner (`node -e`, `python -c`), or search for other callers. Confirm or discard. Repeat 3-4 if discarded.
5. **Fix the cause, not the symptom.** Avoid try/catch that hides errors, `?.` sprinkled to silence undefined, or changing tests to match wrong behaviour.
6. **Verify.** Re-run the exact reproduction from step 1. Run the related tests. Remove temporary logs.
7. **Report.** One or two sentences: the root cause and the fix. Mention anything you suspect but didn't verify.

## Common causes worth checking early
- Wrong working directory or relative path.
- Environment variable missing (`.env` not loaded) — don't read `.env` itself, check whether the code loads it.
- Async: missing `await`, unhandled promise, race between two writes.
- Version mismatch: check `package.json` / lock file versions against the docs you're relying on.
- Off-by-one, string vs number comparison, mutation of shared objects.
- Cached build output (`dist/`, `.next/`) — rebuild.
