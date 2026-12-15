---
name: testing
description: Use when writing, fixing or running tests, adding test coverage for a change, or setting up a test framework in a project.
---

# Testing

## Find what exists first
- Look at `package.json` scripts, `pytest.ini`/`pyproject.toml`, `go.mod`, existing `*test*` files. Use the framework and style already there.
- Learn how to run ONE test (e.g. `npx vitest run path -t "name"`, `pytest path::test_name`, `go test ./pkg -run Name`).

## If there is no framework
| Stack | Default |
|---|---|
| Node (ESM, no build) | built-in `node:test` + `node:assert` (`node --test`) |
| Vite / React | Vitest + @testing-library/react |
| Python | pytest |
| Go | standard `testing` |

## Writing good tests
- One behaviour per test; name it after the behaviour ("returns 404 when the user is missing").
- Arrange → act → assert. Keep setup visible in the test.
- Test edge cases: empty input, boundaries, invalid input, error paths.
- Don't test implementation details or private functions; test the public behaviour.
- Mock only the outside world (network, time, filesystem when needed), never the unit under test.
- A bug fix gets a test that fails before the fix and passes after.

## Running
- Run the specific test first, then the whole suite.
- Never weaken or delete a failing test to make it pass unless the user agrees the test is wrong.
- Report: how many passed/failed and the command used.
