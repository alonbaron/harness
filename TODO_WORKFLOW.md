# harness — TODO

Contract: [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md) · Architecture: [ARCHITECTURE_ROADMAP.md](ARCHITECTURE_ROADMAP.md) · Rules: [CLAUDE.md](CLAUDE.md) · Handoff log: [docs/handoff.md](docs/handoff.md)

Status legend: `[ ]` not started · `[IN PROGRESS]` · `[FINISHED - PENDING MERGE]` · `[MERGED/DONE]` · `[BLOCKED]` (with the blocker)

Phases 1 to 4 are tracked in [docs/phase-1-audit.md](docs/phase-1-audit.md) section 6, not here.

## Phase 5: the roster

Alon approved the design docs on 2026-12-09, with the default answer to each of C1 to C9 in [SOURCE_OF_TRUTH.md §5](SOURCE_OF_TRUTH.md#5-for-alon-to-confirm). Tasks 5.D and 5.0 to 5.7 were merged to `main` on 2026-12-10 as `d4d4cfc` (#3), with the findings of both 2026-12-09 reviews fixed. Task 5.8, the exit, was done the same day: the three commands of Roadmap §7 passed on merged `main`, and Alon watched one real run on the roster. The record is the 2026-12-10 entry of [docs/handoff.md](docs/handoff.md).

The roster was removed on 2026-12-15 (Alon's decision, tracker and roster removal): `src/roster.ts`, `src/roster-page.ts`, `src/roster-view.ts`, `src/plugin-cards.ts`, their tests and the `roster` npm script are gone. claude-skills `scripts/tracker.mjs --ledger` is the single viewer. The rows below are the record of what was built.

| # | Task | Architecture Ref | Status | Branch |
|---|---|---|---|---|
| 5.D | Design docs for Phase 5: this file, the SoT, the roadmap, `CLAUDE.md`, the handoff log. Written and approved 2026-12-09. | all | [MERGED/DONE] | feature/phase-5-interface |
| 5.0 | Record the 2026-12-09 decisions where the older docs still say otherwise: a dated note under the table in audit section 6 (the live source is the ledger, not an OTel stream); in the README, the phase table's row 5 and the last "Limits" bullet. Docs only. | [SoT §4 D1-D3](SOURCE_OF_TRUTH.md#4-decisions) | [MERGED/DONE] | feature/phase-5-interface |
| 5.1 | `src/plugin-cards.ts`: the resolve hook, the three imports from `--plugin`, the start-up check of the eight functions, exit 2 with the missing name. Test: one `linesPanel` and one `usagePanel` drawn from the real checkout. | [Roadmap §3.1](ARCHITECTURE_ROADMAP.md#31-structure), [SoT D6](SOURCE_OF_TRUTH.md#4-decisions) | [MERGED/DONE] | feature/phase-5-interface |
| 5.2 | `src/roster-view.ts`: ledgers and log tails to the view model. Run states, appearance states, seats, the silence bound, the formatters. Tests write their ledgers with the real `openLedger`, and cover: a killed run, a `died` stage with no cost, a second refute round, a ledger with no run row. | [Roadmap §2.3](ARCHITECTURE_ROADMAP.md#23-view-model), [SoT §2](SOURCE_OF_TRUTH.md#2-domain-model), I3, I4, I5 | [MERGED/DONE] | feature/phase-5-interface |
| 5.3 | `src/roster-page.ts` and `src/roster.ts`, single pass: the run page (navigation, RUN, CAPS, AGENTS, LOG, footer), the escape, the CSP, atomic writes inside `--out`. | [Roadmap §3.2-3.4, §4.2-4.5](ARCHITECTURE_ROADMAP.md#3-generator), I1, I2, I7 | [MERGED/DONE] | feature/phase-5-interface |
| 5.4 | The index page: the table, the totals line, the empty state, links between runs. | [Roadmap §4.1](ARCHITECTURE_ROADMAP.md#41-the-index-past-runs) | [MERGED/DONE] | feature/phase-5-interface |
| 5.5 | `--watch`: the pass loop, the reload script with Pause, the hold rules and the stale notice, the last page without a script. Measure a pass over 100 ledgers and write the figure into Roadmap §6. Do the checks the UX review could not do on a spec: real rendering, 400% zoom, a screen reader pass ([Roadmap §4.7](ARCHITECTURE_ROADMAP.md#47-ux-review-2026-12-09)). The first two are done and written up in [Roadmap §4.8](ARCHITECTURE_ROADMAP.md#48-ux-review-of-the-real-pages-2026-12-09); the screen reader pass is not, and is listed under "Not scheduled". | [Roadmap §3.3, §4.6](ARCHITECTURE_ROADMAP.md#33-one-pass), [SoT D9](SOURCE_OF_TRUTH.md#4-decisions) | [MERGED/DONE] | feature/phase-5-interface |
| 5.6 | `test/roster-exit-check.mjs`: parts A, B and D scripted, part C behind `--demo`. The scripted parts pass on today's `runs/`. `--demo` is built and has not been run: it is Alon's to watch. | [Roadmap §7](ARCHITECTURE_ROADMAP.md#7-the-exit-check) | [MERGED/DONE] | feature/phase-5-interface |
| 5.7 | README: a "Watching a run" section, the phase table's row 5 status; `package.json`: a `roster` script. | [Roadmap §3.2](ARCHITECTURE_ROADMAP.md#32-command-line) | [MERGED/DONE] | feature/phase-5-interface |
| 5.8 | Exit: the three commands of Roadmap §7 pass on merged `main`; Alon watches one real run on the roster. Done 2026-12-10 on `main` at `d4d4cfc`: the unit tests passed (78 tests: 77 passed, 1 skipped), the scripted exit check exited 0, and Alon ran `--demo` and answered yes to each of its six items. He then watched run `20261210T084054750Z-15740` live on the roster. | [Roadmap §7](ARCHITECTURE_ROADMAP.md#7-the-exit-check) | [MERGED/DONE] | feature/phase-5-exit |

## Phase 6: the build-loop eval

Alon approved the design docs on 2026-12-10, with the recommended answer to each of EC1 to EC14 in [SOURCE_OF_TRUTH.md §10](SOURCE_OF_TRUTH.md#10-for-alon-to-confirm). Steps: [Roadmap §14](ARCHITECTURE_ROADMAP.md#14-execution-phases). Tasks 6.3, 6.4 (its `validate`), 6.7 and 6.8 touch something outside this repo or spend the plan, and each needs Alon's yes when it is reached.

| # | Task | Architecture Ref | Status | Branch |
|---|---|---|---|---|
| 6.D | Design docs for Phase 6: Part B of the SoT and of the roadmap, this table, `CLAUDE.md`, the handoff log. Written and approved 2026-12-10. | all | [MERGED/DONE] | feature/phase-6-design |
| 6.0 | Record Phase 6 where the older docs end at row 5: a dated note under the table in audit section 6 with the row-6 wording of Roadmap §16, and a row in the README's phase table. Remove "proposed, not approved" from the docs' headers. Docs only. Audit section 7 is not touched. Done 2026-12-10 on the design branch, with the approval. | [Roadmap §16](ARCHITECTURE_ROADMAP.md#16-the-exit-check), [SoT EC13](SOURCE_OF_TRUTH.md#10-for-alon-to-confirm) | [MERGED/DONE] | feature/phase-6-design |
| 6.1 | `src/run.ts`, `--result-tag`: clone the base branch alone (`--single-branch --no-tags`), push the task branch to `refs/tags/eval-<run id>`. Settle U4 first: whether that clone leaves `refs/remotes/origin/HEAD` for `src/run.ts:349`. A run without the flag is unchanged. Built 2026-12-10. U4: that clone leaves no such ref when `--branch` is given, so with the flag the default branch is read with `git ls-remote --symref` (Roadmap §9.4). | [SoT ED3, EI4](SOURCE_OF_TRUTH.md#9-decisions), [Roadmap §9.4](ARCHITECTURE_ROADMAP.md#94-not-known) | [MERGED/DONE] | feature/phase-6-eval |
| 6.2 | `src/run.ts`, `--verify` and `--verify-gate`: a gate row after build, after each fix and at the end, written with `stageStart` and `stageEnd`; no push when the last gate fails. Tests with the real `openLedger`: `ledger.mjs report` and the roster on a ledger with gate rows (U7). `test/exit-check.mjs` skips rows whose stage is `gate` (R9). Built 2026-12-10. U7: both draw a gate row; it carries `turns` 0 and zero tokens besides `usd` 0, or the roster marks the run's totals as lower bounds (Roadmap §9.4). A run with no `--task` whose planner picked no row labels its end gate `gate:end`. | [SoT §7.5, ED4, ED5](SOURCE_OF_TRUTH.md#75-gate), [Roadmap §11.5](ARCHITECTURE_ROADMAP.md#115-failure-paths) | [MERGED/DONE] | feature/phase-6-eval |
| 6.3 | In `alonbaron/harness-fixture`: push branches `base/1.2` at `0b89a32` and `base/1.3` at `283c36c`; turn on branch protection for them and for `main`. Outside this repo: Alon's yes for each. Done 2026-12-10, five changes on five yeses. The branches were made through the GitHub API (`POST …/git/refs`), not pushed, so no clone was needed and no ref that exists could move. Both bases are locked; `main` is not locked; all three refuse force pushes and deletion, admins included. `feature/slug` is left unprotected. Read back with `git ls-remote` and `gh api`: every earlier ref is where it was. | [SoT §7.2, EI4, EC3](SOURCE_OF_TRUTH.md#72-task) | [MERGED/DONE] | feature/phase-6-eval |
| 6.4 | `evals/tasks/` for T1, T2 and T3: `task.json` and a checker each, written from the fixture's `SOURCE_OF_TRUTH.md`. `src/score.ts`: classify a run, the score sandbox, K1 to K9, the claims W1 to W7. `eval validate` and `eval score`. Find the command that puts `npm` on PATH in the sandbox (U3). `validate` boots a real sandbox with no model: Alon's yes. | [SoT §7.6 to §7.8, EI1 to EI3](SOURCE_OF_TRUTH.md#76-score-the-checks), [Roadmap §11.3](ARCHITECTURE_ROADMAP.md#113-one-cell-in-order) | [MERGED/DONE] | feature/phase-6-eval |
| 6.5 | `src/eval.ts run`: plan files, the fingerprint, `--max-total-cost`, `--go`, resume, the lost-cell rule. `evals/arms/` for A0, A2 and A3 with the one-leaf check. `evals/plans/` for tranche 1 and tranche 2. | [SoT §7.3, §7.4, EI5 to EI8](SOURCE_OF_TRUTH.md#73-arm), [Roadmap §12](ARCHITECTURE_ROADMAP.md#12-the-first-waves) | [ ] | feature/phase-6-eval |
| 6.6 | `src/eval.ts report`: the tables of Roadmap §11.4, the Wilson interval, the noise rule, the gate's counts, the position table. | [Roadmap §11.4](ARCHITECTURE_ROADMAP.md#114-the-report), [SoT ED6](SOURCE_OF_TRUTH.md#9-decisions) | [ ] | feature/phase-6-eval |
| 6.7 | Tranche 1, the noise floor: nine baseline runs, about $32 by estimate, $72 at the caps. Alon's yes, with the count and the cap; he reads the plan window before and after (U8). The report goes into `docs/handoff.md`, and Alon reads it before 6.8. | [Roadmap §13](ARCHITECTURE_ROADMAP.md#13-run-budget), [SoT ED12](SOURCE_OF_TRUTH.md#9-decisions) | [ ] | feature/phase-6-eval |
| 6.8 | Tranche 2, the arms: 27 runs, about $95 by estimate, $216 at the caps. Alon's yes. | [Roadmap §12.3, §13](ARCHITECTURE_ROADMAP.md#123-order) | [ ] | feature/phase-6-eval |
| 6.9 | Exit: parts A and B of Roadmap §16 pass on merged `main`; both reports are in `docs/handoff.md`; Alon writes a keep or a reject beside each arm. | [Roadmap §16](ARCHITECTURE_ROADMAP.md#16-the-exit-check) | [ ] | feature/phase-6-eval |

## Part C: task profiles

Written on 2026-12-14 and merged to `main` the same day: harness PR #16 (`b53f3fe`) and claude-skills PR #45 (`51d22fb`). [SoT Part C](SOURCE_OF_TRUTH.md#part-c-task-profiles-in-the-harness-runtime), [Roadmap §17 to §19](ARCHITECTURE_ROADMAP.md#part-c-task-profiles-in-the-harness-runtime). The loop side is on claude-skills `main` (PR #45). PRs merge with merge commits only: `gh pr merge <N> --merge`.

| # | Task | Architecture Ref | Status | Branch |
|---|---|---|---|---|
| C.1 | `src/run.ts` and `src/loop.ts`: `--profile`, serial stages by default and `--parallel-lenses`, `scripts/` copied in, `pluginRoot` and `pushEachStage: false` for the loop, a push after each `ok` stage (none with `--result-tag`), the resume line, the batch fix's gate label, `EVAL_RUN_FLAGS` for the eval. Built 2026-12-14 with tests against `test/fake-sbx.mjs`; merged in PR #16. | [SoT PS1 to PS7](SOURCE_OF_TRUTH.md#11-scope), [Roadmap §17, §18](ARCHITECTURE_ROADMAP.md#17-what-changes-in-srcrunts-and-srcloopts) | [MERGED/DONE] | feature/task-profiles |
| C.2 | `src/usage.ts`: the usage-window gate (prior per profile, median of logged costs once one exists, start iff current% + estimate <= 100) and the session log; the gate, `--no-gate` and the session row in `src/run.ts`. Built 2026-12-14 with `test/usage.test.ts` and `test/run.test.ts`; merged in PR #16. | [SoT PD2, PS8, PS9](SOURCE_OF_TRUTH.md#13-decisions), [Roadmap §20](ARCHITECTURE_ROADMAP.md#20-the-usage-gate-and-the-watchdog) | [MERGED/DONE] | feature/task-profiles |
| C.3 | `src/watch.ts`: the watchdog that resumes a run a usage limit ended, with the command the run printed, once the gate allows. Built 2026-12-14 with `test/watch.test.ts`; merged in PR #16. | [SoT PS10](SOURCE_OF_TRUTH.md#11-scope), [Roadmap §20](ARCHITECTURE_ROADMAP.md#20-the-usage-gate-and-the-watchdog) | [MERGED/DONE] | feature/task-profiles |
| C.4 | Docs: `README.md` (the new flags, serial default, the push after each stage, resume) and `docs/task-profiles.md` (the gate and the watchdog, after C.2 and C.3). README done 2026-12-14; `docs/task-profiles.md` written 2026-12-14 and linked from the README. | [Roadmap §19](ARCHITECTURE_ROADMAP.md#19-steps) | [MERGED/DONE] | feature/task-profiles |

## Not scheduled

Deferred on purpose. Each needs a decision in the SoT before it becomes a task.

| Item | Why it waits |
|---|---|
| `alias` and `effort` on the `stage-start` row, so a live card can name its model | A ledger change in claude-skills ([SoT D8, N1](SOURCE_OF_TRUTH.md#4-decisions)). |
| A label argument on `usagePanel`, so CAPS does not read USAGE | A card change in claude-skills (N1). |
| The light theme's `mute` (4.2:1) and `warn` (4.4:1) text, under WCAG's 4.5:1 | The mod's palette, in claude-skills (N1). [Roadmap §4.7](ARCHITECTURE_ROADMAP.md#47-ux-review-2026-12-09), U4. |
| What a running stage is doing (tool calls as they happen) | Needs a streaming output from `claude -p`, which audit section 8 has not verified (N5). |
| A screen reader pass over a live page | Needs a person with a screen reader; the session that built 5.5 had none. What it has to settle is in [Roadmap §4.8](ARCHITECTURE_ROADMAP.md#48-ux-review-of-the-real-pages-2026-12-09). |
| An index that reloads while the watcher runs, live run or not | Today it follows only while a run is live ([Roadmap §2.4](ARCHITECTURE_ROADMAP.md#24-files-written)); §4.8, V7. |
| `src/run.ts` starting the watcher itself | [SoT C8](SOURCE_OF_TRUTH.md#5-for-alon-to-confirm). |
| Eval arms past the first wave: spec on opus, invariants on sonnet, no acceptance lens, `maxFixRounds` of 1, effort per stage | Wave 2, after tranche 2 is read ([Roadmap §12.2](ARCHITECTURE_ROADMAP.md#122-arms)). Effort per stage needs a harness flag: the loop's efforts are literals (EN1). |
| New fixture rows built to be missed: a spec that is easy to leave incomplete, a break of a fixture invariant | Decided after tranche 1 ([SoT EC5](SOURCE_OF_TRUTH.md#10-for-alon-to-confirm)). Each needs an authored checker and a golden. |
| A replay of the refute round alone on frozen trees with seeded defects, to measure what a lens lets through | Needs the loop to start at refute: a change in claude-skills (EN1). |
