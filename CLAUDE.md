# harness — Rules

Stack: TypeScript run directly by Node 24 or newer, no build step, no dependencies; the alon-skills checkout beside this repo is the plugin it loads.

Status of this file: **approved by Alon on 2026-12-09 with the Phase 5 design docs.** The lines that name Phase 6 were added on 2026-12-10 with its design docs, and Alon approved them the same day.

## Commands

| Scope | Install | Test | Lint | Format |
|---|---|---|---|---|
| root | none (no dependencies) | `node --test "test/*.test.ts"` (`npm test` runs the same) | none | none |

No lint or format command exists in this repo. Do not invent one in a task; adding one is its own decision.

Never run these without Alon asking for that run in the same conversation: `node src/run.ts` against the real `sbx` (it spends the Max plan and pushes to a repo), and `node test/exit-check.mjs --run-on-host` (it runs code an unattended stage wrote, outside any sandbox). Tests use `test/fake-sbx.mjs`: no sandbox, no model, no network.

## Git (mandatory, no exceptions)
- Open `feature/<topic>` branch BEFORE first edit. Never commit to `main`.
- Micro-commit per logical step. Conventional Commits (feat/fix/refactor/chore/docs/test).
- Commits are authored by the repo owner alone — never add an AI co-author or `Co-Authored-By` trailer, never mention AI in commit messages or PRs.
- Never delete branches. Never force-push. Never skip hooks. PRs only.

## Workflow
1. Locate the task in `TODO_WORKFLOW.md`; mark `[IN PROGRESS]`; state which architecture file you reference.
2. Load `SOURCE_OF_TRUTH.md` + the relevant section of `ARCHITECTURE_ROADMAP.md` before coding. Never guess an API surface: the ledger's rows are defined in claude-skills `scripts/ledger.mjs`. Read them at the commit you build against.
3. Update status: `[FINISHED - PENDING MERGE]` at PR open, `[MERGED/DONE]` after merge, `[BLOCKED]` with the blocker noted.
4. PR when every task in a phase is `[FINISHED - PENDING MERGE]`.
5. On close, append a dated entry to `docs/handoff.md` (newest-first) — what shipped, what's left, and any `Left for <id>: ...` note for the next task to pick up.

## Reference precedence
- Phase plan and settled decisions (auth, sandbox, repo split): `docs/phase-1-audit.md` sections 6 and 7. Do not reopen section 7.
- Apex truth: `SOURCE_OF_TRUTH.md`. Part A is Phase 5, approved 2026-12-09. Part B is Phase 6, approved 2026-12-10.
- Architecture + phases: `ARCHITECTURE_ROADMAP.md`, in the same two parts.
- Tasks: `TODO_WORKFLOW.md`.
- Handoff log: `docs/handoff.md` (newest entry first).
- How a run works today: `README.md`.

## Architecture-change rule (sync)
If a task changes any architectural fact, update `SOURCE_OF_TRUTH.md` → `ARCHITECTURE_ROADMAP.md` FIRST, THEN write code. A line marked `(proposed)` in those files is not a fact until Alon confirms it; when he does, remove the mark in the same change.

## Phase 5 guard rails
- The roster was removed on 2026-12-15 (Alon's decision, tracker and roster removal). claude-skills `scripts/tracker.mjs --ledger` is the single viewer of a run.
- No change in claude-skills for Phase 5 (SoT N1). If a task seems to need one, stop and ask.
- Text from a ledger or a log is data: escape it, never link it, never parse a log line into a field (SoT I2, D8).

## Phase 6 guard rails
- A score never comes from a stage's report. A stage's result is a claim; its truth is an exit code the harness read or the result's tree (SoT EI1).
- A task's checker never enters a run sandbox or the fixture repo (SoT EI2).
- No result's code runs on this machine. The scorer runs it in a sandbox of its own (SoT EN6, ED2).
- No eval run without Alon's yes for that tranche in the same conversation, naming its count of runs and its cap. `eval run` without `--go` only prints the plan (SoT EI8). The same goes for `eval validate`, which boots a sandbox.
- Never force-push or reset a branch of `harness-fixture`. A result goes to its own tag (SoT ED3, EI4).
- No change in claude-skills for Phase 6 (SoT EN1). If a task seems to need one, stop and ask.
