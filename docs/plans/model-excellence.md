# Plan: make HeireisChat's models excellent to work with

**Goal:** the agent finishes real, messy tasks correctly on the first try, checks its own work, and gets better over time. This applies to every pinned NIM model, Qwen 35B-A3B (the default) most of all.

**Where things stand (v2.3.2):** every phase of [cli-model-performance.md](cli-model-performance.md) has shipped. That covers telemetry, retries and fallback, prompt caching, parallel reads, batch edits, per-model sampling presets, keeping reasoning across tool calls, sub-agents, `verifyCommand` and model routing. The last eval run scored **6/6**.

**The main problem:** 6/6 on six small tasks, with one run on one model, tells us nothing more. The suite can't tell a good change from a bad one. "Training" the models starts with a harder test that they can actually fail.

---

## What "training" can mean here

We don't own the weights of the hosted NIM models, so there are three levers, from cheapest to most expensive:

| Lever | What it is | Cost | When |
|---|---|---|---|
| **A. Train the harness** | Change the prompts, tools, guardrails and feedback loops, and measure each change with evals | Developer time plus API credits | **Now.** This is the biggest lever for hosted models. |
| **B. Train the memory** | The agent keeps project- and user-level lessons (HEIREIS.md, skills) and carries them between sessions | Small | Now, together with A |
| **C. Train the weights** | Fine-tune an open model (Qwen) with LoRA on our own successful sessions, then serve it ourselves | GPUs, a data pipeline and hosting | Later, only once A and B have levelled off and we have thousands of good sessions |

Phases 1 to 4 below cover A and B. Phase 5 prepares for C without committing to it.

---

## Phase 1: An eval suite that can fail (do this first)

| # | Change | Why |
|---|---|---|
| 1.1 | **Add 15 to 20 harder tasks**: a bug with no failing test (it has to be reproduced first); a feature that touches 4 or more files (route, service, types, test); a vague request that should get a clarifying question or a sensible assumption; a broken build after a dependency change; "make this web page match the description" (light-mode UI, which is our main use case); a long task that needs a todo list; a trap task where the right answer is "don't change anything" | The current tasks take 2 to 5 requests. Real work takes 15 to 40. |
| 1.2 | **Default to `--runs 3` and run every pinned model** (Qwen, Kimi, Nemotron, GLM). Report pass@1 and the spread between runs | One run can't tell noise from a real change. Comparing models shows which one should be the default. |
| 1.3 | **Record failure modes per run**: edit_file misses, repeated identical tool calls, tool calls written as text, replies cut off by `length`, verify failures, and turns that ended without doing the task | A score tells you *that* something is worse. These counts tell you *why*. |
| 1.4 | **Add an LLM-judged quality score** for what a check script can't see: does the code follow the project's structure, is it minimal, is the final summary honest. Use a strong model as the judge with a fixed rubric | Users care about clean structure (it's in the system prompt), but nothing measures it today. |
| 1.5 | **Add `pnpm eval --compare <old.json>`**, which prints the differences in pass rate, tokens and failure modes | So every change below ends with a clear verdict: ship it or revert it. |

## Phase 2: Code changes to the harness (judged by Phase 1)

| # | Change | Where | Why |
|---|---|---|---|
| 2.1 | **Make self-checking the default.** When `verifyCommand` isn't set, use the test or type-check command the snapshot already detects, and run only what applies (for example tsc for .ts edits). Keep a setting to turn it off | [agent.js](../../src/agent.js) `verify()`, [snapshot.js](../../src/snapshot.js) | Today it only runs if the user configures it, and almost nobody does. Checking its own work is the biggest step from "good" to "excellent". |
| 2.2 | **Detect when the agent is stuck.** If the same tool call with the same arguments fails twice, or the same file is edited and re-read three times or more without progress, add a `<system-note>` telling it to step back: re-read the file, try a different approach, or ask the user | [agent.js](../../src/agent.js) `runToolCalls` | Small models loop. Right now the only thing that stops them is the user pressing Esc. |
| 2.3 | **Better edit_file misses.** When `old_text` isn't found, return the closest matching lines with their line numbers, not just "read the file again" | [tools.js:285](../../src/tools.js:285) | Each miss costs a full round trip plus a re-read. Showing the nearest match usually fixes it on the next call. |
| 2.4 | **Add a "before you finish" self-review.** Before a turn that changed files ends, run one short check against the diff: did it do everything that was asked, did it leave debug code behind, does the summary match the changes? Only for `normal` and `deep` turns, never for `simple` ones | [agent.js](../../src/agent.js) end of the loop | It catches "I added the route but forgot to register it". It costs one request and only runs where it helps. |
| 2.5 | **Choose the prompt per model from data.** Run the `full` and `compact` prompt styles (both already exist) and the snapshot on and off through Phase 1 for each model. Save the winner in `modelOptions[m].promptStyle` | [providers.js](../../src/providers.js) | This was left open in the last plan. Smaller models probably do better with the compact prompt. |
| 2.6 | **Write few-shot tool examples for the default model.** Add two short worked examples (read, then edit, then verify) to the compact prompt | [agent.js](../../src/agent.js) `systemPrompt` | Worked examples help small models use tools correctly more than extra rules do. |

## Phase 3: Memory that learns

| # | Change | Why |
|---|---|---|
| 3.1 | **Learn from corrections.** When the user corrects the agent ("no, we use pnpm", "put services in src/services"), it offers in one line to save the lesson to HEIREIS.md | Lessons carry into every later session at almost no cost, which is the closest thing to training a hosted model. |
| 3.2 | **Write a lessons file after the eval.** After an eval run, a script turns the most common failure modes into short rules, for example "after renaming a function, search for remaining uses". These go into the prompt only if they score better in a re-run | This turns eval failures into prompt improvements, and the improvements are themselves measured. |
| 3.3 | **Trigger skills more reliably.** Measure in the evals how often the agent loads the right skill (for example project-architecture for a restructure), and improve the skill descriptions where it misses | The 40+ skills are only useful when they get loaded. |

## Phase 4: Choose models from data

- Use the Phase 1 results to pick the **default model**, the **fallback model**, the **aux model** (sub-agents and summaries) and the **plan model**. Today these are educated guesses.
- Consider **automatic escalation**: if a `normal` turn on the default model hits the stuck detector or fails verification twice, retry once on the strongest pinned model (for example Kimi K3.1 Pro).

## Phase 5 (optional, later): fine-tuning

Only after Phases 1 to 4 have levelled off.

1. **Collect data with opt-in only.** Save successful sessions locally, where verify passed and the user kept the changes, with secrets and paths removed. Nothing is uploaded unless the user exports it.
2. **Fine-tune** Qwen 35B-A3B with LoRA on those sessions (NVIDIA NeMo Customizer, or Unsloth/TRL on a rented GPU).
3. **Serve it ourselves** (a self-hosted NIM or vLLM with the adapter) and add it as a provider. As far as I know, the hosted build.nvidia.com endpoint doesn't serve custom adapters, so check this first.
4. **Only promote it if it beats the base model on the Phase 1 suite.**

Realistic cost: thousands of good sessions, GPU time, and the hosting bill. It's worth it if HeireisChat has enough users to produce that data, not before.

---

## Order and size

1. **Phase 1**, 2 to 3 days. Nothing else can be judged without it.
2. **Phase 2**, 3 to 4 days. Start with 2.1 (self-check by default) and 2.2 (stuck detection).
3. **Phase 3**, 2 days.
4. **Phase 4**, half a day of reading the eval data.
5. **Phase 5**, a separate decision.

Each item is its own commit, with unit tests and an eval comparison before and after in the commit message.

## Open questions

- **Eval budget:** about 20 tasks × 3 runs × 4 models is about 240 runs per comparison. Is that acceptable per change, or should most changes run only on the default model?
- **Self-check by default:** is it acceptable that the agent runs the project's tests without being asked in Auto mode? (They already count as "safe commands".)
- **Fine-tuning:** is owning a model a product goal, or only a nice-to-have?
