# Changelog

## 0.1.0

The first numbered version: what was merged to `main` up to PR #19 (2026-12-15). It needs Node 24 or newer, `sbx`, and a checkout of alon-skills.

- `src/run.ts` runs the alon-skills build loop as one `claude -p` process per stage inside a Docker Sandboxes microVM. `--max-cost` and `--max-minutes` cap the run, every stage gets a row in a run ledger, and the result leaves the sandbox by `git push` only, never to the default branch (#2).
- `--result-tag` pushes a run's result to its own tag from a clone of one branch (#11).
- `--verify` and `--verify-gate` run the owner's commands at fixed points and record the exit codes. With the gate on, a failed last check stops the push (#12).
- `src/eval.ts validate` and `score` prove the eval's three checkers and score a finished run in a separate sandbox (#15).
- `--profile` picks a task profile. Stages run one at a time unless `--parallel-lenses` is given, the branch is pushed after each stage, and a cut run prints the command that resumes it (#16).
- A usage gate checks the plan window before a run starts, and `src/watch.ts` resumes a run that a usage limit ended (#16).
- CI runs the tests on pull requests and on `main` (#17).

The roster, the HTML pages of Phase 5 (#3), was removed again in #17. alon-skills `scripts/tracker.mjs --ledger` draws a run instead.

Not in this version: `eval run` and `eval report` (tasks 6.5 and 6.6). No eval run has been made.
