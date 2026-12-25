# Changelog

## 0.1.0

The first numbered version: what was merged to `main` up to 2026-12-25. It needs Node 24 or newer, `sbx`, and a checkout of alon-skills.

Harness PR numbers and commit hashes refer to the private pre-release history, which is not public.

- `src/run.ts` runs the alon-skills build loop as one `claude -p` process per stage inside a Docker Sandboxes microVM. `--max-cost` and `--max-minutes` cap the run, every stage gets a row in a run ledger, and the result leaves the sandbox by `git push` only, never to the default branch (#2).
- `--result-tag` pushes a run's result to its own tag from a clone of one branch (#11).
- `--verify` and `--verify-gate` run the owner's commands at fixed points and record the exit codes. With the gate on, a failed last check stops the push (#12).
- `src/eval.ts validate` and `score` prove the eval's three checkers and score a finished run in a separate sandbox (#15).
- `--profile` picks a task profile. Stages run one at a time unless `--parallel-lenses` is given, the branch is pushed after each stage, and a cut run prints the command that resumes it (#16).
- A usage gate checks the plan window before a run starts, and `src/watch.ts` resumes a run that a usage limit ended (#16).
- CI runs the tests on pull requests and on `main` (#17).
- A signal to `src/watch.ts` alone now stops its run, waits for it and frees the lock last. Before, the watchdog ended at once and left a run that could die later without stopping its sandbox (#21).
- `src/run.ts` takes any "You've hit your ... limit" message from claude as a usage limit. "Weekly limit" used to be read as a dead stage, and the run exited 0 (#21).
- Stages compact their context at 300,000 tokens: `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in `vm/stage-settings.json` (#21).

The roster, the HTML pages of Phase 5 (#3), was removed again in #17. alon-skills `scripts/tracker.mjs --ledger` draws a run instead.

Not in this version: `eval run` and `eval report` (tasks 6.5 and 6.6). No eval run has been made.
