# Plan: get more out of the models in the h-chat CLI

**Goal:** make HieriesChat (h-chat) agents finish more tasks correctly, with fewer requests, fewer tokens and less waiting, on every provider, and NVIDIA NIM most of all.

**Where things stand (v2.0.1):** every provider goes through one OpenAI-compatible streaming client ([src/api.js](../../src/api.js)). The agent loop ([src/agent.js](../../src/agent.js)) runs tool calls one at a time. Old tool output stays in the history until full compaction ([src/compact.js](../../src/compact.js)). Nothing measures how well a model performs.

---

## Status (2026-12-16)

All phases are implemented on `feat/model-telemetry-reliability`. Notes on what differs from the plan:

- **2.1** The permission mode moved out of the system prompt into a `<system-note>` on the user's message, so the system prompt and the tool list never change mid-conversation. `exit_plan_mode` is always offered and refused outside plan mode.
- **2.7** ripgrep is used only when `rg` is already on PATH. No new dependency.
- **3.1** Reasoning is sent back only for the current turn's tool loop (`keepReasoning`: Qwen and Kimi presets).
- **3.3** The native Anthropic client uses `@anthropic-ai/sdk`. It does not edit history: it uses server-side tool-result clearing and `drop_block` for thinking blocks, because current Claude models check that earlier turns weren't edited.
- **4.3** Routing is by setting: `planModel` while planning, `auxModel` for sub-agents and compaction summaries.
- Live eval after Phases 2–4: 6/6 on `qwen/qwen4-35b-a3b`, ~21.7k tokens per passing task, 59% of input cached, 0 retries (`test/evals/results/2026-12-16T04-09-21.json`). Tokens per passing task went up a little on the tasks shared with the first baseline, because the system prompt is now longer (snapshot, `task` tool, new rules). The next tuning step is to compare `promptStyle: "compact"` and `projectSnapshot: false` with the evals.

## Phase 0: Measure first (needed before any tuning)

Without numbers we can't tell whether a change helped.

1. **Per-request telemetry.** In `streamChat`, record time to first token, tokens per second, prompt and completion tokens, and cached tokens (`usage.prompt_tokens_details.cached_tokens` when the provider reports them). Send them in the `assistant` event and add them up in `runTurn` stats.
   - Show them in a `/stats` command and in `--output-format json`.
2. **Eval suite** (`test/evals/`). Use 15 to 25 small fixed tasks in throwaway fixture repos: fix a failing test, rename a symbol across files, add an endpoint, answer a question about the code. Each task gets a check script.
   - Runner: `node test/evals/run.js -m nvidia:qwen/qwen4-35b-a3b --runs 3`. It reports the pass rate, requests, tokens and time for each model.
   - Run it before and after every phase below, and keep the results in `test/evals/results/`.

## Phase 1: Reliability (quick wins)

| # | Change | Where | Why |
|---|--------|-------|-----|
| 1.1 | **Stream idle timeout and mid-stream retry.** Abort when no bytes arrive for about 90 s. If the stream breaks before any content or tool call arrives, retry the request with the same backoff as today. | [api.js:175](../../src/api.js:175), stream loop at 214 | `timeout: 0` means a stalled NIM stream hangs forever. Connection errors are retried, but stream drops are not. |
| 1.2 | **Fallback model.** Add a `fallbackModel` setting, for example `"nvidia:z-ai/glm-5.3-flash"`. Use it after repeated 503 or 429 errors, or when a key is refused for the model, and send a notice. | [agent.js](../../src/agent.js) `request()` | Busy hosted models currently use up 7 retries and then fail the turn. |
| 1.3 | **Recover tool calls written as text.** Some open models write `<tool_call>{…}</tool_call>` or a JSON block into `content` instead of `tool_calls`. Parse these as a fallback (opt in per model with `modelOptions[m].textToolCalls`). | [api.js](../../src/api.js) end of `streamChat` | Otherwise the turn ends and the user sees raw JSON. |
| 1.4 | **Fix the read_file cutoff.** A 2,000-line read often goes over the 20 KB `cap()`, so the text is cut mid-line and the model doesn't learn which offset to read next. Count characters as lines are added, stop at a whole line, and give the next `offset`. | [tools.js:281](../../src/tools.js:281) | The model rereads or guesses, which wastes steps. |

## Phase 2: Fewer tokens, faster turns

| # | Change | Where | Why |
|---|--------|-------|-----|
| 2.1 | **Keep the prompt prefix stable for caching.** Send the same tool list in every mode, and refuse plan-mode tools in `runTool` instead of removing them from the schema. Rebuild the system message only when its text really changed. | [agent.js:125](../../src/agent.js:125), [session.js](../../src/session.js) | Changing `tools` or the system text invalidates the provider's prefix cache, so the next request is charged in full. DeepSeek, OpenAI, Gemini and some NIM backends cache automatically. |
| 2.2 | **Clear old tool results before compacting.** Once the context passes about 50%, replace tool results older than the last N steps with a short placeholder like `[output of read_file src/x.js cleared, read it again if needed]`. Keep summarization for when the context passes 80%. | new `pruneToolResults()` in [compact.js](../../src/compact.js) | Old file reads and command output take up most of the context. Clearing them costs nothing and doesn't lose the thread the way a summary can. |
| 2.3 | **Run read-only tools in parallel.** When one reply has several `read_file`, `list_dir`, `search`, `web_fetch` or `web_search` calls, run them with `Promise.all`. Keep writes and commands in order. Add to the system prompt: "call independent tools in the same reply". | [agent.js:183](../../src/agent.js:183) | Exploration needs fewer steps and less waiting. |
| 2.4 | **Batch edits.** Give `edit_file` an `edits: [{old_text, new_text, replace_all?}]` form. Add a matching fallback that ignores whitespace when the exact match fails and only one candidate is found. | [tools.js:372](../../src/tools.js:372) | "old_text not found" is the most common failure for smaller models, and each miss costs a full round trip. |
| 2.5 | **Make the chunking rule depend on max tokens.** Only include the "split files over 250 lines" rule when the provider's `maxTokens` is under about 16K. | [agent.js:50](../../src/agent.js:50) | NIM allows 65K output. The rule forces needless `append_file` round trips there. |
| 2.6 | **Use a cheaper aux model.** Add an `auxModel` setting for compaction summaries (and later for titles and sub-agents). | [compact.js](../../src/compact.js) `compactHistory` | Summaries don't need the main model's reasoning. |
| 2.7 | **Faster search.** Use `rg` when it's on PATH, and fall back to the current JS scan. Respect `.gitignore`. | [tools.js](../../src/tools.js) `search` | It's faster, and results are less noisy on large repos. |

## Phase 3: Answer quality per model

| # | Change | Where | Why |
|---|--------|-------|-----|
| 3.1 | **Keep reasoning across tool calls.** For thinking models that need it (Kimi, DeepSeek-style `reasoning_content`, GLM), store the reasoning on the assistant message and send it back on the next request. Control this per model with `modelOptions[m].keepReasoning`. | [agent.js:170](../../src/agent.js:170), [api.js](../../src/api.js) `sanitize` | Reasoning is dropped today. Several thinking models plan worse, or reject the request, when their earlier reasoning is missing mid tool loop. |
| 3.2 | **Fill in the model presets.** Fill `modelOptions` for each pinned model with the sampling values from its model card, separately for thinking and non-thinking (temperature, top_p, top_k, presence_penalty). Set `thinkingKey` and `reasoning_effort` where the model supports them. Add a `/effort low\|medium\|high` command that maps to each model's own setting. | [providers.js:29](../../src/providers.js:29) | Qwen and Kimi have no preset now (`{}`), so they get the generic 0.5/0.6 defaults. |
| 3.3 | **Native Anthropic adapter.** Anthropic is sent through its OpenAI-compatible endpoint today, which has no prompt caching and limited extended-thinking support. Add `src/api-anthropic.js` for the Messages API with `cache_control` breakpoints on the system and tools, adaptive thinking and native tool_use, behind the same `streamChat` interface. | [providers.js:45](../../src/providers.js:45), new file | Large savings for Claude users: cached input costs much less, and thinking works properly. |
| 3.4 | **Starting project snapshot.** Add a short block to the system prompt: git branch and status summary, the top-level tree (depth 2, about 60 entries), and the detected package manager and test command. | [agent.js:37](../../src/agent.js:37) | The model doesn't spend its first 2 or 3 steps on `list_dir` or `git status`. Keep it small and stable for caching. |
| 3.5 | **Prompt variants for smaller models.** Add an optional `promptStyle: "compact"` with shorter rules and explicit tool-call examples, for models under about 30B (for example the Qwen 35B-A3B default). Pick per model, and keep it only if the evals in Phase 0 show a gain. | [agent.js](../../src/agent.js) `systemPrompt` | Long rule lists hurt small models more than they help. |

## Phase 4: Bigger pieces (after Phases 1 to 3 show results)

- **Sub-agent tool (`task`).** Starts a read-only agent on the aux model that has its own context and returns only a summary. Exploration stops filling the main context.
- **Self-check step.** After file edits, run the project's test or type-check command automatically (from HIERIES.md or detected) and send failures back to the model before the turn ends. Make it configurable with `verifyCommand`.
- **Per-task model routing.** Use the aux model for planning and exploration and the strong model for edits, with the eval results as the deciding data.

---

## Order and size

1. Phase 0, about 1 to 2 days. It goes first because everything else is judged against it.
2. Phase 1, about 1 day. Low risk, and failed turns are fixed right away.
3. Phase 2, about 2 to 3 days. Items 2.1, 2.2 and 2.3 give the largest savings.
4. Phase 3, about 3 to 4 days. 3.3 is the largest single item and can ship on its own.
5. Phase 4: decide after looking at the eval data.

Each item is its own commit, with unit tests in `test/core.test.js`. Ship them as 2.1.x releases, one phase per minor version, and note the eval results in the changelog.

## How we verify

- `pnpm test` stays green, with new unit tests for: retrying after a stream drop, parsing text tool calls, the read_file character cap, clearing tool results, batch edits, and keeping reasoning (payload snapshot).
- Eval suite before and after each phase. The target is a pass rate the same or better, with at least 25% fewer tokens per passing task after Phase 2.
- Manual smoke test with `h-chat` against NIM (the default Qwen, Kimi, GLM) and one other provider.

## Open questions

- Which models matter most to optimize for: NIM only, or Claude and OpenAI users too? That decides how early 3.3 should come.
- Is a small optional dependency acceptable (for example bundling `rg` through `@vscode/ripgrep`), or must the CLI stay at axios only?
- Should eval runs go in CI (they cost API credits), or stay a manual script?
