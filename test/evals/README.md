# Evals

Small, fixed coding tasks that show how well a model does with h-chat: whether it passes, how many
requests and tokens it needs, and how fast it answers. Run them before and after a change to the
agent, the prompts or the model settings, and compare the results.

```sh
pnpm eval -m nvidia:qwen/qwen4-35b-a3b
pnpm eval -m nvidia:qwen/qwen4-35b-a3b,nvidia:z-ai/glm-5.3-flash --runs 3
pnpm eval -m groq:llama-3.3-70b-versatile --tasks rename-symbol,large-file-edit --keep
```

Options: `-m` models (comma separated, default h-chat's default model), `--runs` runs per task,
`--tasks` which tasks, `--mode` permission mode (default `auto`), `--timeout` seconds per run,
`--keep` keep each run's project folder for inspection.

These make real API calls and use credits. They are not part of `pnpm test`.

## Tasks

| Task | What it checks |
|------|----------------|
| `fix-failing-test` | finds an off-by-one bug from a failing test, leaves the test alone |
| `rename-symbol` | renames a function across three files |
| `add-function` | implements a small function from a spec |
| `answer-question` | answers from the code without editing (value spread over two files) |
| `large-file-edit` | edits one function deep inside a 4,500-line file (read offsets, search) |
| `extract-helper` | moves duplicated code into a shared module without changing behaviour |

## Adding a task

Make a folder in `tasks/` with `task.json` (`{ "prompt": "...", "timeout": 300 }`), a `fixture/`
folder with the starting project, an optional `setup.js` run in the copy first, and `check.js`.
The runner calls `node check.js <projectDir> <resultFile>`, where the result file is the JSON from
`h-chat -p --output-format json`. Exit code 0 means pass. Make sure the check fails on the untouched
fixture and passes on a correct solution.

## Results

Every run writes `results/<timestamp>.json` with each run's numbers and a summary per model:
pass rate, tokens per passing task, requests, time, time to first token, tokens per second,
share of input tokens served from the provider's cache, and retries.
