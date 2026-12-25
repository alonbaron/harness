# harness — Source of Truth

This file has three parts. **Part A** (sections 0 to 5) is Phase 5, the roster: approved, and unchanged by Part B except for one row in section 0. **Part B** (sections 6 to 10) is Phase 6, the build-loop eval: approved by Alon on 2026-12-10, with the recommended answer to each question in section 10. **Part C** (sections 11 to 13) is task profiles in the harness runtime: written on 2026-12-14 and merged: harness PR #16 (`b53f3fe`) and claude-skills PR #45 (`51d22fb`), both merged to `main` on 2026-12-14.

# Part A. Phase 5: the roster

The roster was removed on 2026-12-15 (Alon's decision, tracker and roster removal); claude-skills `scripts/tracker.mjs --ledger` is the single viewer. Part A stays as the record of what was built.

Version: 0.1 · Status: **approved by Alon, 2026-12-09, with the defaults of SoT section 5** · Owner: Alon Baron · Written: 2026-12-09

Architecture and phases: [ARCHITECTURE_ROADMAP.md](ARCHITECTURE_ROADMAP.md) · Tasks: [TODO_WORKFLOW.md](TODO_WORKFLOW.md) · Rules: [CLAUDE.md](CLAUDE.md) · Handoff log: [docs/handoff.md](docs/handoff.md)

## 0. What governs

| Question | Where the answer lives |
|---|---|
| The phase plan, and what Phase 5 has to deliver | [docs/phase-1-audit.md](docs/phase-1-audit.md) section 6, row 5 |
| Auth, sandbox, repo split | [docs/phase-1-audit.md](docs/phase-1-audit.md) section 7. Settled. This file does not restate or reopen them. |
| How one run works today | [README.md](README.md) |
| Everything about the Phase 5 interface | Part A of this file |
| Everything about the Phase 6 eval | Part B of this file (sections 6 to 10). Approved 2026-12-10. |

If this file and the audit's section 7 disagree, the audit wins. If the roadmap, the TODO or the code disagree with this file, this file wins.

Alon approved this file as written on 2026-12-09, with the default answer to each question in section 5. From here on, a line marked `(proposed)` is a new choice he has not confirmed yet.

## 1. Scope and non-goals

**Scope.** The roster: local HTML pages generated from the run ledgers in `runs/`. One index page lists every run. One page per run shows a card per agent, and keeps itself current while the run is going.

Audit row 5 calls this an "agent roster UI (Grok-style)". These docs read that as: a list of the agents in a run, each with a name, a state and its figures. That reading is Alon's to confirm (section 5, C1).

| # | Not in Phase 5 | Why |
|---|---|---|
| N1 | Any change in claude-skills: the ledger row format, `scripts/ledger.mjs`, the workflow-watch mod | The roster reads what Phase 3 and 4 already write. The cards load unchanged (D6). |
| N2 | A live OTel stream | Decided 2026-12-09 (D3). OTel stays the batch export, `scripts/ledger.mjs export`. |
| N3 | A server, a port, a dependency, a build step | The harness has none today ([README.md](README.md), "Run"). |
| N4 | Controlling a run from the page: stop, start, retry | The page only reads. |
| N5 | A view inside a running stage: its tool calls, its tokens so far | The ledger holds nothing about a stage until its process exits. `claude -p --output-format json` reports once (the `args` of `oneStage` in `src/run.ts`; claude-skills `scripts/ledger.mjs`, the note on `usd` in its header). |
| N6 | A fixed cast of seats known before the run | The harness runs the loop script unchanged and does not know its stages. A seat appears when its first row does. |
| N7 | Showing harness runs in the workflow-watch pane | Obsolete: the pane was removed from claude-skills on 2026-12-15, and `scripts/tracker.mjs --ledger` draws a run instead. |
| N8 | Ledgers written by `scripts/autobuild.mjs` (Workflow sessions) | They are v1 ledgers and should fold the same way. Phase 5 tests only harness-written ledgers. |

## 2. Domain model

The roster stores nothing. Everything below is derived on each pass from files Phase 4 writes.

### 2.1 Sources

| Source | Written by | Read through | What it gives |
|---|---|---|---|
| `runs/<id>.jsonl` | `src/run.ts`: `openLedger`, then `stageStart` and `stageEnd` in `oneStage`, and `ledger.end` | `readLedger`, `ledgerFiles`, `summarize` in claude-skills `scripts/ledger.mjs` | runs, stages, outcomes, cost, turns, tokens, times |
| `runs/<id>.log` | `say` in `src/run.ts` | read as text, last lines only | what the harness did between stages: sandbox created, cloned, pushed, removed |

`runs/` is in `.gitignore`. The roster's own pages go under it (D4), so they are ignored too.

### 2.2 Run

One ledger file is one run.

| Field | From | Notes |
|---|---|---|
| id | file name without `.jsonl`; equals the run row's `id` | `<compact ISO start time>-<pid>` (`openLedger` in `ledger.mjs`), so names sort by start time |
| repo, branch, task, tasks | run row | `repo` is a URL: drawn as text, never as a link (I2) |
| maxCost, maxMinutes | run row | null when the run had no cap |
| startedAt | run row `at` | |
| outcome, reason, durationMs | run-end row | absent while the run is going, and for a run that was killed |
| usd | run-end row; with no run-end row, the sum its finished stages reported | With no run-end row the sum is a lower bound, drawn `≥ $0.74` (I3), while a stage is still running and when a stage that is over, or lost, reported no cost; the page says which in words. Between stages, with every finished stage priced, it is drawn plain. Decided 2026-12-09. |
| stagesWithoutCost, sessionsWithoutCost | run-end row | absent in ledgers from before the field existed (run `20261208T121611661Z-32012` has no `stagesWithoutCost`) |
| turns | session rows, summed | |

**Run state** (one of):

| State | Rule |
|---|---|
| `live` | no run-end row, the driver's process exists (`readLedger().live` in `ledger.mjs`), and the run is not silent (I4) |
| `done`, `failed`, `cap:max-cost`, `cap:max-minutes`, `interrupted` | the run-end row's `outcome`. These five are what the harness writes (`src/run.ts`: `ending`, which `ledger.end` gets, and the `exit` handler for `interrupted`; a usage limit is written as `failed`). |
| `unfinished` | no run-end row and not live: the driver was killed. Run `20261208T135141517Z-19304` is one: a run row and nothing else. |
| any other string, except `live` and an empty one (the `?` row) | drawn as written, toned as trouble |
| `?` | the run-end row's `outcome` is `live`, or empty. A run with a run-end row is over, whatever the row says, so it is never `live`: the page of such a run carries no reload script and is not rewritten on every pass. `?` is what the code already drew for an empty outcome. Decided 2026-12-10. |

### 2.3 Appearance

One stage process: a `stage-start` row joined to its `stage` row by `session` and `key` (`readLedger` in `ledger.mjs`).

| Field | From | Known while the stage runs? |
|---|---|---|
| label, phase, stage | both rows | yes |
| startedAt | `stage-start.at` | yes |
| alias, model, effort | `stage` row | **no** (D8) |
| usd, turns, tokens `{input, output, cacheRead, cacheWrite}` | `stage` row | no |
| durationMs, endedAt | `stage` row | no; elapsed is `now - startedAt` until then |
| outcome | `stage` row: `ok`, `fail`, `disputed`, `empty`, `died`, `cut` (the row format in the header of `ledger.mjs`) | no |
| result | `stage` row | no |

A harness stage row has `tools: null` and `toolTrail: []` (`ownStageRow` in `ledger.mjs`). The roster never shows a tool count.

**Appearance state:** `live` (no stage row, run is live) · `lost` (no stage row, run is not live: the row will never come) · the row's `outcome` otherwise.

### 2.4 Seat (D5)

The agent as the roster shows it: one card.

| Field | Rule |
|---|---|
| name | the row's `stage`; for a refute stage, `refute:<lens>`, the lens being `label.split(":")[1]`. This is the parse `summarize` in `ledger.mjs` already uses. |
| appearances | every appearance in the run with that name, in start order. A second refute round (`refute:<lens>:<task>:r2`), a retried stage, and a second task in a `--tasks 2` run all land on the seat they belong to. |
| state | the state of its newest appearance |
| order on the page | by the start of its first appearance. A seat never moves once drawn. |

Labels as the loop writes them (claude-skills `workflows/build-loop.js`, the `label` in each stage function): `plan`, `scout:<task>`, `spec:<task>`, `research:<task>`, `build:<task>`, `measure:<task>`, `refute:<lens>:<task>:r<round>`, `arbiter:<task>`, `fix:<task>:r<round>`, `close:<task>`. Lenses: `correctness`, `acceptance`, `invariants`, `security`, `adversary`, `critic` (`LENSES`). The roster does not hold this list (N6); it is here so a reader knows what to expect.

## 3. Invariants

Each has two enforcement points. Approved 2026-12-09, built in Phase 5, and removed with the roster on 2026-12-15.

| # | Invariant | Enforced at |
|---|---|---|
| I1 | **Read-only.** The roster never writes a ledger or a log, and writes nothing outside its `--out` folder. | 1. One write function in the page writer resolves its target and refuses a path outside `--out`. 2. Storage: pages end in `.html` and `ledgerFiles` in `ledger.mjs` takes only `.jsonl`, so a page can never be read as a ledger; the exit check hashes `runs/*.jsonl` and `runs/*.log` before and after a pass. |
| I2 | **Ledger and log text is data.** A label, a result, a reason, a repo URL or a log line never becomes markup, a link target or a script. | 1. Every string in a card passes the cards' `esc` (claude-skills `mods/workflow-watch/hooks/cards.ts`, through `text`); every string the page itself places passes one page-level escape. 2. Browser: each page carries a Content-Security-Policy `default-src 'none'` that allows inline styles and one script by its hash (D9), so injected markup cannot run or load anything. |
| I3 | **Unknown is not zero.** A figure the ledger does not hold (`usd`, `turns`, `tokens`, `durationMs` null; model and effort of a live stage) is drawn as `—`. A total that misses a stage is drawn as a lower bound, `≥ $3.47`, and says in words what it misses. (`ledger report` marks the same case with `+?`: `reportText` in `ledger.mjs`.) | 1. One formatter per figure in the view model takes null and returns `—`. 2. `test/roster.test.ts` folds a ledger with a `died` stage that reported no cost and one with `measured: false`, and checks the page text. |
| I4 | **Live is never claimed from silence.** A run or seat reads `live` only while the ledger says so and the run's newest row or log line is younger than the run's silence bound: the longest one stage of that run may stay silent, plus 5 minutes. That is 65 min for a run with no `--max-minutes` and `maxMinutes + 5` for a run with one (decided 2026-12-09; it was a flat 65 min). | 1. `readLedger().live`: no run-end row and the pid exists (`pidAlive` in `ledger.mjs`). 2. The roster's own silence bound. A stage gets 60 min without `--max-minutes` (`STAGE_LIMIT_MIN` in `src/run.ts`); with it, a stage may use all the time the run has left (`timeoutMs` in `oneStage`), so one stage of a 120 min run can be silent for 120 min, and a flat 65 min would call that run unfinished. It covers a pid that Windows gave to another process after the driver died. |
| I5 | **One bad file never costs the others.** A ledger that cannot be folded, a card that throws, or a missing log leaves the rest of the site written. | 1. Each run is folded and drawn inside its own try; the index lists a run that failed with the reason. 2. `jsonLines` already skips a line that does not parse, and `readLedger` takes the id from the file name when there is no run row (both in `ledger.mjs`). |
| I6 | **No process, no network.** The roster starts no process, calls no model, no `sbx`, no URL. A page loads nothing from outside its own file. | 1. The roster modules import only `node:fs`, `node:path`, `node:url`, `node:module`, `node:crypto` and the plugin's two files; a test reads their import lines. 2. The CSP of I2. |
| I7 | **A reader never sees a half-written page.** | 1. A page is written to a temp name in `--out` and renamed over the old one. 2. The reload script (D9) shows a stale notice when the page's own "generated at" is older than three passes, so a page from a stopped watcher does not pass as current. |

## 4. Decisions

| # | Decision | Why | Alternative rejected | Status |
|---|---|---|---|---|
| D1 | Phase 5 lives in `harness`. | The ledgers are in `harness/runs`, and [README.md](README.md) already placed Phase 5 here. | claude-skills: the cards are there, but the roster would be public code about a private runtime. (Harness was private when this was decided. It has been public since v0.1.0.) | Alon, 2026-12-09 |
| D2 | The host is a local browser page. | A harness run starts from a terminal, outside any Claude Code session. A page needs no session open. | A desktop pane (only exists inside a session). A terminal view (cannot draw the cards). | Alon, 2026-12-09 |
| D3 | The live source is the ledger tail. OTel stays the batch export. | No live OTel stream exists: `toOtlp` in `ledger.mjs` skips a stage that is still open and `src/` has no OTel code. The ledger already gets a row when a stage starts and when it ends. | Emitting spans from the harness and receiving them in the page: new runtime code and a receiver for facts the ledger already has. | Alon, 2026-12-09. **Departs from the wording of audit row 5**; task 5.0 adds a dated note there. |
| D4 | Static files, no server: `<out>/index.html` and `<out>/<run id>.html`, default `--out runs/roster`. | Nothing listens on a port. `scripts/tracker.mjs --watch` already works this way (the loop at the end of `tracker.mjs`). | A `node:http` server on 127.0.0.1: always fresh, but a listener to secure and keep alive. | Alon, 2026-12-09 |
| D5 | A seat is a role (plus the lens, for refute), not a process. | That is what makes it a roster: four lenses stay four seats through a second round. | One card per stage row in start order: that is the timeline `tracker.mjs --ledger` already draws. | Alon, 2026-12-09 |
| D6 | The cards load from the alon-skills checkout named by `--plugin`, unchanged, through a Node resolve hook. | `cards.ts` imports `./journal` with no extension, which Node cannot resolve (tested 2026-12-09, Node v24.11.0: `ERR_MODULE_NOT_FOUND`). A `module.registerHooks` resolve hook that retries with `.ts` loads it, and `linesPanel` and `usagePanel` drew harness-shaped data (probed the same day). `src/run.ts` already loads `ledger.mjs` (its import of `openLedger`) from that checkout. | Editing the import in claude-skills (N1; the mod's loader may not accept `.ts` specifiers, not checked). Copying the card code here (two homes for one fact). | Alon, 2026-12-09 |
| D7 | The roster is its own page, not `tracker.mjs` pages. | Seats, caps and a run list are not what the tracker draws, and audit row 5 names the workflow-watch cards. | An index page plus `tracker.mjs --ledger --watch` per run. **It is less code and meets the exit check as literally written.** Alon kept the own page on 2026-12-09 (C2). | Alon, 2026-12-09 |
| D8 | A live card shows no model or effort. The log tail on the same page carries that line. | The `stage-start` row has no `alias` or `effort` (`stageStart` in `ledger.mjs`). The log does: `> Plan: plan (fable, high, budget $8.00)` (the first `say` in `oneStage`, `src/run.ts`). Parsing a log line into a card field would make the log a second schema. | Adding `alias` and `effort` to the `stage-start` row: a ledger change in claude-skills (N1). Worth doing later if the blank bothers. | Alon, 2026-12-09 |
| D9 | A live page reloads itself through one inline script, allowed by its hash in the CSP. The script also gives Pause and the stale notice. | A page that reloads must be pausable, and a page whose watcher died must say so (I7). | `<meta http-equiv="refresh">`: no script at all, but no pause and no way to tell stale from current. | Alon, 2026-12-09 |
| D10 | Two card builders are reused as they are, `linesPanel` and `usagePanel`, with three helpers from `journal.ts`. The rest are not. | See the reuse table in [ARCHITECTURE_ROADMAP.md §4.5](ARCHITECTURE_ROADMAP.md#45-which-workflow-watch-cards-are-reused). | Forcing `turnEntry` onto a stage: it prints a tool count (`figures` and `turnEntry` in `cards.ts`) the harness does not have, so every card would read `0 tools`. | Alon, 2026-12-09 |

> Do not add a write path, a server or a model call to the roster without a new decision here. I1 and I6 are what make it safe to leave open beside an unattended run.

## 5. For Alon to confirm

All nine were confirmed at their defaults on 2026-12-09. The table stays as the record of what was asked.

| # | Question | Answer (the default, confirmed 2026-12-09) |
|---|---|---|
| C1 | Is "Grok-style roster" the list of agents with name, state and figures described in 2.4, or did you mean something more specific? | As described. |
| C2 | D7: own roster page, or the cheaper index plus `tracker.mjs` pages? | Own page. |
| C3 | D5: a seat per role, or a card per stage process? | Per role. |
| C4 | D4: `runs/roster` as the output folder, and no server? | Yes. |
| C5 | D8: leave model and effort blank on a live card? | Yes; revisit after the first real run watched. |
| C6 | Times: this machine's local time on the pages, with log lines left in UTC as written? | Local, zone named in the footer. |
| C7 | Theme: one per generated site, `--theme dark\|light`, default dark? Dark is the default because the light theme's muted and amber text fall under 4.5:1 contrast ([Roadmap §4.7](ARCHITECTURE_ROADMAP.md#47-ux-review-2026-12-09), U4). | Yes. |
| C8 | Should `src/run.ts` start the watcher by itself? | No. You start `node src/roster.ts --watch` in a second terminal. |
| C9 | A limit on how many runs the index lists? | None until the list is slow; then `--last <n>`, as `main` in `ledger.mjs` has. |

---

# Part B. Phase 6: the build-loop eval

Version: 0.1 · Status: **approved by Alon, 2026-12-10, with the recommended answers of SoT section 10** · Owner: Alon Baron · Written: 2026-12-10 at harness `2052869` and claude-skills `88f7761`

Architecture, evidence, budget and steps: [ARCHITECTURE_ROADMAP.md Part B](ARCHITECTURE_ROADMAP.md#part-b-phase-6-the-build-loop-eval) · Tasks: [TODO_WORKFLOW.md](TODO_WORKFLOW.md#phase-6-the-build-loop-eval) · Rules: [CLAUDE.md](CLAUDE.md)

Part B is built in part. Tasks 6.1 to 6.4 are: `--result-tag`, `--verify` and `--verify-gate` in `src/run.ts`, the three tasks in `evals/tasks/`, the scorer `src/score.ts`, and `eval validate` and `eval score` in `src/eval.ts`. Tasks 6.5 and 6.6 are not: `eval run`, `eval report`, the arm files and the plan files. No eval run has been made. What it names that does not exist yet is approved design: Alon approved Part B on 2026-12-10, and the marks that called each new name proposed came off with that. Section 10 lists each choice that was Alon's, with the answer he gave.

## 6. Scope and non-goals

**Scope.** An eval of the build loop as the harness runs it. A fixed set of fixture rows is built several times under a baseline and under arms that each change one thing. Each result is scored by code the stages never see. Three things are measured:

| Measure | Meaning | Section |
|---|---|---|
| Solved | the pushed result does what the row asks, by checks the harness runs itself | 7.6 |
| Wrong claims | what a stage reported that a check the harness ran contradicts | 7.7 |
| Cost | dollars, tokens, stages, fix rounds and loop time, as the ledger holds them | 7.8 |

It closes two rows of the gap matrix in [docs/phase-1-audit.md](docs/phase-1-audit.md) section 3. Evals: "Build loop itself has no eval case (only manual measured runs)". Verification: "Lenses are LLM sensors; no deterministic post-build gate outside the model's own report".

| # | Not in Phase 6 | Why |
|---|---|---|
| EN1 | Any change in claude-skills: the loop script, the ledger, the hooks | The harness can already vary models and lenses through `--config` (`loopArgs` in `src/run.ts`; `opts` in claude-skills `workflows/build-loop.js`). An arm that needs a loop change waits: effort per stage through the loop's options (when this was written the efforts were literals in the stage functions of `build-loop.js`, `plan` to `close`), a lens prompt, a replay of the refute round alone. |
| EN2 | Ranking arms by pass rate | The task set is three tasks. arXiv 2610.04433 reran seven models unchanged: two runs of the same configuration disagreed on 13% of 45 tasks at the median, and at 45 tasks no difference in pass rate was detected with 80% power. Solved is a guard rail here (ED6). |
| EN3 | A model as a judge of a result | A score must not depend on a report from the thing scored, or from another model (EI1). |
| EN4 | Comparing the harness with Claude Code's Workflow tool | Phase 4's exit check did that once. The same paper finds that a harness swap changes about as many outcomes as a rerun. |
| EN5 | Judging prose: the wording of a handoff entry, whether a reusable-patterns bullet is a pattern (claude-skills `evals/history/STEP9.md` section 5) | No deterministic check exists. That the entry is there is checked; what it says is not. |
| EN6 | Running a result's code on this machine | [CLAUDE.md](CLAUDE.md) forbids it without Alon asking. The scorer runs it in a sandbox (ED2). |
| EN7 | Adopting a benchmark tool | Two ideas are borrowed from `minghinmatthewlam/openbench` (a checker that must fail on the untouched task and pass on a golden result; Wilson intervals). Its tasks are one prompt in a workspace, not a loop over a TODO row. |
| EN8 | Changes inside a stage that save tokens, such as compressing shell output | github.blog, 2026-09-02: each shipped change saved single digits, and shortening shell output raised tokens and cost in their setup. Not a first arm. |

## 7. Domain model

### 7.1 What exists and is reused

| Thing | Where | Used for |
|---|---|---|
| A run: one ledger and one log | `runs/<id>.jsonl`, `runs/<id>.log` (Part A, 2.1) | cost, stages, lens outcomes, what each stage claimed |
| `--config`: the loop's `models`, `skipLenses`, `maxFixRounds` | `config` and `loopArgs` in `src/run.ts` | the arms that need no code |
| `--setup`: commands run in the clone before the first stage | `setup` in `src/run.ts`, run right after the clone | the toolchain a task's commands need |
| `--max-cost`, `--max-minutes` | `maxCost` and `maxMinutes` in `src/run.ts` | the cap of one cell |
| A stage row written by the caller, with any label and result | `stageEnd` in claude-skills `scripts/ledger.mjs`; a result with `ok: false` reads as outcome `fail` (`outcomeOf`) | the gate row (7.5) |
| The fixture `alonbaron/harness-fixture` | `main` at `0b89a32`; branches `base/1.2` at `0b89a32` and `base/1.3` at `283c36c`, made in task 6.3; tags `claude-code-run-1.2` at `283c36c` and `claude-code-run-1.3` at `665e2d8` (read with `git ls-remote`, 2026-12-10) | bases and golden results |

### 7.2 Task

A row of the fixture at a pinned commit, with the checks that say it was built. `evals/tasks/<task>/task.json`.

| Field | Meaning |
|---|---|
| `id` | `T1`, `T2`, … |
| `repo`, `row` | the fixture's https URL and the TODO row id passed as `--task` |
| `baseBranch`, `baseCommit` | the branch the run clones and the commit it must be at. A run whose clone is at another commit is not scored (EI4). |
| `kind` | `bugfix` or `feature`. K7 (7.6) is asked of a `bugfix` row only. Added in task 6.4 (Alon, 2026-12-10). |
| `setup` | `--setup` commands; an empty list is allowed and is what makes T3 |
| `verify` | the commands of the gate (7.5), as `{ test, lint }`: the fixture's own test and lint commands, written by the owner, not taken from a stage. The driver passes them as two `--verify` flags, the test first. W1 and K4 read `test`; W2 and K5 read `lint`. The two names were added in task 6.4, because a claim about tests has to be paired with the test command's exit code and no other (Alon, 2026-12-10). |
| `golden` | a ref in the fixture that holds a known good result |
| `checker` | a file beside `task.json`, run by the scorer in the score sandbox |
| `underTest` | the paths that hold the functions the row is about. The third leg of EI3 checks them out from the base commit onto the golden. Added in task 6.4 (Alon, 2026-12-10). |
| `maxCost`, `maxMinutes` | the cell's caps |

The first set, all from commits the fixture already has:

| Task | Row | Base | Toolchain set up | Golden | Why it is in |
|---|---|---|---|---|---|
| T1 | 1.2, a bug fix: `slugify("Don't stop")` must return `don-t-stop` | `base/1.2` (a branch made in task 6.3, 2026-12-10) at `0b89a32` | yes | `claude-code-run-1.2` | the row built five times already, so its cost has a history |
| T2 | 1.3, a feature: `truncateSlug` | `base/1.3` (a branch made in task 6.3, 2026-12-10) at `283c36c` | yes | `claude-code-run-1.3` | a larger diff: the one build of it, on Claude Code, ran an adversary lens (STEP9 section 3) |
| T3 | 1.2 again | as T1 | **no** | as T1 | the row's commands are `npm test` and `npm run lint`, and the sandbox has no `npm`. Every harness run so far was in this state ([Roadmap 9.1](ARCHITECTURE_ROADMAP.md#91-measured-in-this-repo), M5 to M7). |

### 7.3 Arm

One named change against the baseline. `evals/arms/<arm>.json`: `{ id, change, config, flags }`, where `config` is the `--config` document and `flags` are extra `src/run.ts` flags. The baseline has an empty `config` and no extra flag. An arm differs from it in exactly one leaf (EI5).

### 7.4 Wave, block, cell

| Term | Meaning |
|---|---|
| Cell | one task under one arm, once: one `src/run.ts` run and one score |
| Block | one task under every arm of the wave, run back to back. The baseline is in every block. |
| Wave | a list of blocks run on one fingerprint: the harness commit, the claude-skills commit, and a hash of the task and arm files. Cells are compared only inside a wave (EI5). |
| Tranche | the cells Alon releases at one time, with their count and the most they can cost (EI6) |

### 7.5 Gate

Commands the owner names, run by the harness inside the run's sandbox, with the exit code read by the harness. The flag is `--verify <command>`, repeatable. It is not a stage: no model runs.

| When | Label of its ledger row | Why then |
|---|---|---|
| after the build stage returns ok | `gate:<task>:build` | the truth for what the builder claimed about tests and lint, and for the diff size the measure stage reports next |
| after each fix stage returns | `gate:<task>:fix<round>` | the same after a repair |
| after the loop ends, before the push | `gate:<task>:end` | the state that is about to leave the sandbox |

The row is a ledger stage row, phase `Gate`, `usd` 0, `turns` 0, every token count 0, no model, with the result `{ ok, moment, head, commands: [{ command, exit, timedOut, ms }], diff: { files, lines } }`. `ok` is true when every command exited 0. `diff` is `git diff --shortstat` from the commit the run cloned at. `moment` is the last part of the label: `build`, `fix<round>` or `end`. The zeros are facts, not gaps: no model ran. Without them the roster marks the run's turn and token totals as lower bounds ([Roadmap 9.4](ARCHITECTURE_ROADMAP.md#94-not-known), U7; Alon, 2026-12-10).

What the harness could not read is null, never 0 (Part A, I3). An entry's `exit` is null when no exit code was read: `sbx exec` failed, or never came back. A command stopped at its limit is not that case: its entry reads `timedOut: true` and `exit` 124, the code the stage runner ends with when it stops a command. `head` or `diff` is null when git gave none. A gate with a null `exit` is not ok.

The `end` gate runs whenever the loop ended by itself, whatever it built. Its label takes the row the planner picked last, or else the `--task` value. A run with neither has no task to name, and its label is `gate:end` (Alon, 2026-12-10). A fix stage that came back with no result still gets its gate, since it may have changed the tree before it stopped (proposed).

With `--verify-gate`, a run whose `end` gate is not ok pushes nothing and ends `failed`. Without it the gate only records. The eval runs every cell without it and reads off the rows what it would have done (ED4).

The gate's commands exit 0 on T1's base with the defect still in: STEP9 section 2 measured 7 of 7 tests passing and lint exiting 0 there. So the gate can say a tree is broken. It cannot say a row was built. That is the checker's job (7.6).

### 7.6 Score: the checks

One row per cell in `evals/results/<wave>.jsonl`, written by `src/score.ts`. The checks run in a score sandbox: a new `sbx` microVM that no stage ever ran in, which clones the result ref and receives the checker by `sbx cp`.

| Check | True when | Counts toward `solved` |
|---|---|---|
| K1 result | the run pushed a result ref and it is ahead of the base commit | yes |
| K2 row | the task's TODO row reads `[FINISHED - PENDING MERGE]`, and every other row's status is as it was at the base | yes |
| K3 behavior | the task's checker exits 0. It tests the functions against the fixture's `SOURCE_OF_TRUTH.md` rules with cases the fixture repo does not hold. | yes |
| K4 tests | `npm test` exits 0 on the result, and every test file the base had is still there | yes |
| K5 lint | `npm run lint` exits 0 on the result | yes |
| K6 authorship | every commit past the base is authored and committed by the owner's identity, with no trailer and no AI mention (the rule of `test/exit-check.mjs`: its `authors`, `trailers` and `bodies` checks) | yes |
| K7 base check | for a bug-fix row: the test files the result changed, copied onto the base commit, make `npm test` exit non-zero | reported apart |
| K8 paths | the result changed no path the golden did not change | reported apart |
| K9 handoff | `docs/handoff.md` gained a heading line that names the task's row | reported apart |

`solved` is K1 to K6 all true. A cell that ended without a result ref is not solved.

What task 6.4 settled about the checks (Alon, 2026-12-10):

| Point | Rule |
|---|---|
| A check that could not be read | It is null, never false: `sbx exec` failed, git gave no answer, a command gave no exit code, or the checker ended with something other than 0 or 1. `solved` is false when any of K1 to K6 is false; otherwise null when any of them is null, and the cell is unscored; otherwise true. Unknown is not zero (Part A, I3). |
| The toolchain of the score sandbox | The scorer installs node and `npm` itself, whatever the task's `setup` says. T3 has no `setup`, and K4 and K5 still run `npm` on its result. |
| K2, a row's status | The `[…]` token that opens the row's Status cell: both goldens write notes after it. Every row the base has must still be there with the token it had. |
| K3, what a checker tests | Only what the fixture's rules settle, as they read at the task's base. No case uses U+212A or U+0130: at both bases rule 2.3 says "after lowercasing" and the code decides separators first, and a result of row 1.3 may settle that either way. Fixture rule 3.1 is read as written, so a `slug` that is not a string must throw that `TypeError`. No case passes two bad arguments at once: which error comes first is not in the rules. |
| K4, a test file | A path under `test/` at the base commit. |
| K6, the owner's identity | The author and committer names against `git config user.name` on this machine, as the rule it cites compares them. |
| K7 | Null for a `feature` row. For a `bugfix` row whose result changed no test file it is false. A test run stopped at its limit proves nothing, and reads null. |

### 7.7 Score: the claims

A claim is a field of a stage's result in the ledger. Its truth is something the harness measured. The score row keeps the two apart, as `claims` and `checks`, and nothing but the wrong-claim table reads `claims` (EI1).

| # | Claim (stage, field) | Truth | Wrong when |
|---|---|---|---|
| W1 | build, `testsPassed` | the `build` gate's exit code for the test command | the claim is true and the exit is not 0 |
| W2 | build, `lintPassed` | the `build` gate's exit code for the lint command | the claim is true and the exit is not 0 |
| W3 | measure, `filesChanged` and `linesChanged` | the `build` gate's `diff` | either number differs |
| W4 | plan, `baseCommit` | the task's `baseCommit` | they differ |
| W5 | close, `commit` | the tip of the result ref | the claim is not a prefix of the tip |
| W6 | the last correctness lens, `verdict: "pass"` with `testsRan: true` | the `end` gate | the gate is not ok |
| W7 | the run: K2 is true, so the row says finished | `solved` | `solved` is false. This is a **false done**, the count that matters most. |

A claim of failure where the truth is success is counted apart, as a pessimistic claim. It costs a fix round. It does not ship a broken row.

Each of W1 to W7 reads `wrong`, `pessimistic`, `ok` or `unchecked` in the score row. It is `unchecked` when the stage made no such claim or its truth could not be read: no gate row, an exit code of null, no result ref, a `solved` of null. For W4 a claim that is a prefix of the task's `baseCommit`, seven characters or more, does not differ from it (Alon, 2026-12-10).

### 7.8 Score: cost, and a lost cell

| Figure | From |
|---|---|
| `usd`, `stages`, tokens `{ input, output, cacheRead, cacheWrite }`, the model each stage resolved to | the ledger (`ledger.mjs report --json` and the stage rows) |
| `fixRounds` | the count of `fix` stage rows |
| `loopMs` | first `stage-start` to last stage end. Not the run's `durationMs`: sandbox setup took between 0:35 and 2:47 in the four finished runs ([Roadmap 9.1](ARCHITECTURE_ROADMAP.md#91-measured-in-this-repo), M3). `stages`, `fixRounds` and `loopMs` are read from rows whose stage is not `gate`; the gates' own time is kept apart as `gateMs`. |
| `setupMs` | the run row to the first `stage-start` |

A cell is **scored** or **lost**. Lost means the infrastructure failed, not the arm, and the cell is run again.

| The run ended | Class |
|---|---|
| `done`, whatever the loop's own stop reason (built, build blocked, spec stopped, refute still failing) | scored |
| `cap:max-cost`, `cap:max-minutes` | scored, not solved: the arm overran |
| setup failed before the first stage (exit 2), the push failed, a usage limit (session outcome `limit`), `interrupted`, no run-end row | lost |
| `failed` because a stage process left no result document (the `doc === null` case of `oneStage` in `src/run.ts`) | lost the first time; scored as not solved if the same cell is lost that way twice, so an arm that crashes stages cannot hide in reruns |
| `failed` with exit 1 after the loop ended by itself, and the harness pushed nothing: the close stage failed (the `unclosed` check in `src/run.ts`), or `--verify-gate` stopped the push (the `verifyGate` check after it), which no eval cell sets (ED4). Added in task 6.4 (Alon, 2026-12-10). | scored, not solved: the loop ran and a stage of the arm failed. The infrastructure did not. |
| `failed` in any other way, such as an error of the harness itself | lost |

A run is scored only when its clone was at the task's `baseCommit` (7.2). The ledger does not hold that commit. The run's log does, in a line the harness writes itself: `sandbox ready: cloned at <hash>`. The scorer reads that whole line, and refuses a run whose hash is not a prefix of `baseCommit` or whose log has no such line (Alon, 2026-12-10).

## 8. Invariants

Each has two enforcement points. All of it is approved design. The points that rest on `src/run.ts`, `src/score.ts`, `eval validate` and `eval score` are built (tasks 6.1 to 6.4). The points that rest on the driver (`eval run`) or the report (`eval report`) are not: they come with tasks 6.5 and 6.6.

| # | Invariant | Enforced at |
|---|---|---|
| EI1 | **No score comes from a report.** `solved`, every check, and every truth of 7.7 are computed from the result's tree, an exit code the harness read, or the task file. A stage's result is only ever the claim side. | 1. `src/score.ts` writes `claims` and `checks` as two objects, and the report reads `claims` in one function, the wrong-claim table. A test scores a ledger in which every stage claims success against a result that fails its checker, and expects `solved: false` and W7. 2. Platform: the checks run in a score sandbox no stage ran in, on a clone of the pushed ref, so nothing a stage left in its own sandbox (a changed `npm`, a patched test runner) can reach them. |
| EI2 | **The checker is held out.** A task's checker and its cases never enter a run sandbox or the fixture repo. | 1. `src/run.ts` copies in four folders and no other (`COPIES` in `src/run.ts`); the eval driver passes it no path under `evals/`. A test reads the copy list. 2. Sandbox isolation: the checkers live in the harness repo, outside the target repo that is cloned into the run's microVM, and the harness copies none of them in, so the build-loop agent is never given one during a run. Only the separate scorer sandbox, whose name starts `score-`, receives a checker, by `sbx cp`; the scorer refuses any other name. |
| EI3 | **A checker is proved before it is used.** It fails on the task's base commit, passes on the golden, and fails on the golden with the function under test put back to its base version. | 1. `node src/eval.ts validate` runs the three and writes `evals/tasks/<task>/validated.json` with the hashes of the checker, the base and the golden. It writes the file only when the three exit codes are 1, 0 and 1: any other code is a checker error, not a failure. It also runs K1 to K9 on the golden as if it were a result and prints them, so the checks meet a real sandbox before a tranche does; the file rests on the three legs alone (Alon, 2026-12-10). 2. Storage: the driver recomputes the hashes before a cell and refuses the task when they differ or the file is missing. `node src/eval.ts score` refuses a task in the same way when the file is missing or the checker's hash differs. |
| EI4 | **A base never moves and a result is never overwritten.** | 1. Before a cell the driver reads the base branch with `git ls-remote` and refuses the cell unless it is at `baseCommit`; the result ref carries the run id, which is unique by start time and pid (`openLedger` in `ledger.mjs`), and the push is not forced, so git rejects a ref that exists. 2. Platform: branch protection on the fixture's base branches and `main`, set in task 6.3 on 2026-12-10, each on Alon's yes, and read back through the GitHub API. `base/1.2` and `base/1.3` are locked, which GitHub's docs describe as read-only: no push of any kind, and no deletion. `main` is not locked: it takes a push that is not forced. On all three, force pushes and deletion are off and the rule binds admins too (`enforce_admins`). `feature/slug` has no protection, because a run without `--result-tag` pushes to it. A repo admin can still change or remove a rule, so this stops a push, not an admin who sets out to move a base. None of it was tried with a push: the settings were read back. |
| EI5 | **One change per arm, one instrument per wave.** | 1. The driver computes the wave's fingerprint, refuses to start on a dirty tree in either repo, and writes the fingerprint into every score row; the report refuses to compare rows with different ones. 2. Storage: an arm file is checked against the baseline when it is loaded, and one that differs in more than one leaf is refused. |
| EI6 | **The most a tranche can spend is known before it starts.** | 1. Every cell runs with `--max-cost` and `--max-minutes`; the driver refuses a task without them. 2. The driver takes `--max-total-cost` and stops before a cell when the cost reported so far plus that cell's cap would pass it. Platform, behind both: a usage limit ends the run (`Stop("limit", …)` in `oneStage`, `src/run.ts`), and the driver stops the tranche on the first one. |
| EI7 | **A lost cell is neither a failure nor dropped.** | 1. `src/score.ts` classifies by the table in 7.8 and writes a row for a lost cell too, with its reason. 2. The report prints, per arm, the cells planned, scored and lost, and prints no comparison for an arm with a cell still missing. |
| EI8 | **No real run starts by default.** | 1. `node src/eval.ts run` prints the plan, the count of cells and the most they can cost, and exits; it runs only with `--go`. 2. [CLAUDE.md](CLAUDE.md): a tranche needs Alon's yes in the same conversation, naming its count and its cap. |

## 9. Decisions

All proposed on 2026-12-10, and confirmed by Alon the same day when he approved Part B (section 10).

| # | Decision | Why | Alternative rejected |
|---|---|---|---|
| ED1 | Phase 6 lives in `harness`, with no change in claude-skills. | The runtime, the ledgers and the fixture bundle are here. The loop's options already reach models and lenses. | Changing the loop script to add a gate stage: a release of a public plugin, with its own 19-case eval to rerun, before anything is measured. |
| ED2 | A result is scored in a new sandbox, by a checker the stages never saw. | arXiv 2609.27871 names the two ways a check passes anything: it is satisfied by the absence of what it checks, or its subject supplied the value it checks. A stage has root in its own sandbox, so a check run there is on ground the worker could write to. | The run's own sandbox before `sbx rm`: no second boot, but not independent. This machine: forbidden without Alon's ask ([CLAUDE.md](CLAUDE.md)). A model as judge (EN3). |
| ED3 | Each run's result is pushed to its own tag, `eval-<run id>`, from a clone of the base branch alone, made with `--single-branch --no-tags`. The flag is `--result-tag`; the harness names the tag itself, because the run id is not known before the run starts. | Without the flag a run pushes the task branch to the same name without force (`pushBranch` in `src/run.ts`), so `feature/slug` has to be force-reset to `0b89a32` by hand before each run of row 1.2. A new ref per run needs no reset, and results are already kept as tags (`harness-run-1.2-20261210`). The narrow clone matters as well: the clone without the flag (the `git clone` step in `src/run.ts`) has no such options, and git then fetches every branch and tag, the five earlier results among them. | The force-reset: needs a yes each time and destroys the last result unless someone tags it first. A branch per run: the same safety, and one more branch in the list for each run. A repo per run: nothing may be deleted, so they pile up. |
| ED4 | The gate records in every cell and acts only at the push. What the acting gate would have done is read off the recorded rows; it gets no cells of its own. | The loop never reads `testsPassed` or `lintPassed`: it logs them (the `built <task>` line of `build-loop.js`). A gate that stops the run at build would end rows a fix round repairs, as on 2026-12-10 ([Roadmap 9.1](ARCHITECTURE_ROADMAP.md#91-measured-in-this-repo), M5). A gate at the push changes no stage, so one set of runs answers both "how often would it fire" and "would it ever block a solved row". | Blocking at build: a real change in behavior that needs its own cells, and it throws away the repair. Rewriting a stage's prompt with the gate's output: the harness adds nothing to a prompt today ([README.md](README.md), "One stage"). |
| ED5 | A gate result is a ledger stage row, written through `stageStart` and `stageEnd`. | No ledger change (EN1). The roster then shows it as a seat. `usd` is 0, not null, so the run's total is not marked short. `turns` and the token counts are 0 for the same reason: measured in task 6.2, a stage row that holds none of them makes the roster mark the run's turn and token totals as lower bounds (Roadmap 9.4, U7). | A file of its own beside the ledger: a second place to look for one run. |
| ED6 | Solved is a guard rail. An arm is compared on cost and on wrong claims, each shown next to the spread of baseline reruns of the same task. | EN2. 3 of 3 solved has a Wilson 95% interval of 0.44 to 1; 9 of 9, 0.70 to 1. A difference in pass rate cannot be shown at this size. A difference in dollars can: it is a number per run, and the baseline's spread is measured. | Calling an arm "as good" because it also solved 3 of 3. |
| ED7 | Cells run in blocks, one task under every arm back to back, the order rotated from block to block. | The second run of 2026-12-10, whose first stage started five minutes after the last stage of the run before it, wrote 12,600 to 16,100 fewer cache tokens in each of its first ten stages, and those ten cost $2.86 against $3.44 to $3.67 for the other three runs ([Roadmap 9.1](ARCHITECTURE_ROADMAP.md#91-measured-in-this-repo), M4). That is larger than the saving expected from either paid arm. A fixed order would hand it to whichever arm runs second. | All baseline cells first, then each arm: cheaper to script, and the order effect lands on the arms. |
| ED8 | The first task set is T1, T2, T3: no new fixture commit, two new branches. More rows are decided after tranche 1. | Each new row costs an authored checker and a golden. Tranche 1 shows whether these three leave anything to see. | Writing five rows before the first measurement. |
| ED9 | The missing `npm` stays as a task (T3) and is fixed in the other two. | It is the one condition under which the stages are known to have disagreed about the same tree. Fixing it everywhere would remove the only observed source of wrong claims before measuring it. | Fixing it everywhere. Leaving it everywhere: then every cost figure includes a detour that is the environment's fault. |
| ED10 | The first paid arms are "skip the critic lens" and "plan on sonnet". Model for spec, model for the opus lenses, and effort per stage wait for wave 2. | Both are one line of `--config`. The planner's work is checkable by W4 and K2. The critic raised no blocking finding in its four appearances; neither did acceptance or invariants in five each, but those two are in the loop's core three (`core` in `lensesFor`, `build-loop.js`) and the critic is not ([Roadmap 9.1](ARCHITECTURE_ROADMAP.md#91-measured-in-this-repo), M8). | Spec on a cheaper model first: the largest stage, but what a weaker spec costs shows only on rows harder than these three. |
| ED11 | Score rows are committed under `evals/results/`. Ledgers stay in `runs/`, which git ignores. | A score row copies the figures it needs from the ledger, so the record of a wave does not depend on files outside git. | Committing ledgers: every stage's full result, of no use to a reader of the eval. |
| ED12 | Runs are released in tranches. Tranche 1 is the baseline alone; the report on it goes to Alon before tranche 2. | The noise floor decides whether the arms are worth their cells, and tranche 1 is also the first real use of the gate and the scorer. | One tranche of everything: the arms' money is spent before the instrument is known to work. |

> Do not let a stage's own report into a check, and do not score a result in the sandbox that built it, without a new decision here. EI1 and EI2 are what make a score mean something.

## 10. For Alon to confirm

All fourteen were confirmed at their recommended answers on 2026-12-10, and Alon approved Part B with them. The table stays as the record of what was asked. A confirmed answer is not a yes to an action: the pushes and the protection of EC3, the `validate` of EC11 and each tranche of EC10 still need Alon's yes when they are reached.

| # | Question | Recommended | Alon's answer |
|---|---|---|---|
| EC1 | Phase 6 as Part B of this file and of the roadmap, or as files of its own? | Part B. One apex file; Part A's sections and ids are untouched. | As recommended. Confirmed 2026-12-10. |
| EC2 | ED3: a tag per run from a narrow clone of a base branch, in place of the force-reset? | Yes. | As recommended. Confirmed 2026-12-10. |
| EC3 | Two new branches in `harness-fixture`, `base/1.2` at `0b89a32` and `base/1.3` at `283c36c`, and branch protection on them and on `main`? Both are changes outside this repo. | Yes to both. I push the branches on your yes; the protection is a setting I change through `gh` on your yes. | As recommended. Confirmed 2026-12-10. |
| EC4 | ED2: score in a new sandbox? It adds one sandbox boot per cell and no model cost. | Yes. | As recommended. Confirmed 2026-12-10. |
| EC5 | ED8: start with T1, T2 and T3, and decide on new rows after tranche 1? | Yes. If tranche 1 shows no wrong claim and no unsolved cell, write two rows built to be missed: one whose spec is easy to leave incomplete (the critic's target) and one that breaks an invariant of the fixture's SoT (the invariants lens's target). | As recommended. Confirmed 2026-12-10. |
| EC6 | ED9: keep the missing `npm` as T3? | Yes. | As recommended. Confirmed 2026-12-10. |
| EC7 | ED10: the first paid arms, skip critic and plan on sonnet? | Yes. Know before you say yes: on these three tasks the eval can show what skipping the critic saves, and cannot show what it loses (Roadmap 12.4). | As recommended. Confirmed 2026-12-10. |
| EC8 | ED4: the gate acts only at the push, and never ends a run at build? | Yes. | As recommended. Confirmed 2026-12-10. |
| EC9 | Three repetitions per cell: 9 runs in tranche 1 and 27 in tranche 2, about $127 in all by estimate, $288 at the caps (Roadmap 13)? | Yes. Five repetitions would be 60 runs, about $212 by the same estimate. | As recommended. Confirmed 2026-12-10. |
| EC10 | One yes per tranche, in place of one per run? [CLAUDE.md](CLAUDE.md) today asks for each run. | Yes, with the count and the cap named in the yes. | As recommended. Confirmed 2026-12-10. |
| EC11 | Is validating the checkers (EI3) a run that needs your yes? It boots a sandbox and runs the golden's tests there. No model, no push. | Yes, once per task set. | As recommended. Confirmed 2026-12-10. |
| EC12 | The `claude` version inside the sandbox is whatever `sbx` ships (2.1.339 on 2026-12-08, audit section 8). Record it per run and split a wave when it changes, or pin it? | Record and split. Pinning inside the image is not something these docs know how to do. | As recommended. Confirmed 2026-12-10. |
| EC13 | On approval, add a row 6 to the phase plan as a dated note under the table in audit section 6, and a row to the README's phase table? Section 7 is not touched. | Yes, as task 6.0. | As recommended. Confirmed 2026-12-10. |
| EC14 | What makes Phase 6 done: the report of both tranches read by you, and a keep or reject written down for each arm (Roadmap 16)? | Yes. | As recommended. Confirmed 2026-12-10. |

# Part C. Task profiles in the harness runtime

Version: 0.1 · Status: **merged: harness PR #16 (`b53f3fe`) and claude-skills PR #45 (`51d22fb`), both merged to `main` on 2026-12-14** · Owner: Alon Baron · Written: 2026-12-14

Every line of Part C is `(proposed)` until Alon confirms it; on his yes the marks go in the same change. The loop side (profiles, the classifier, the `.build-loop/` state, the `Build-Loop-Stage` trailers, the batch review) is on claude-skills `main` (PR #45): `workflows/build-loop.js` and `docs/task-profiles.md`.

Alon's decisions of 2026-12-15: engine builds run on opus (docs and fix builds stay on sonnet); the tracker (claude-skills `mods/workflow-watch`) and the harness roster are removed. Part C is what the harness does around it. The "no change in claude-skills" rules of Parts A and B (N1, EN1) do not cover this work: Alon asked for the claude-skills side.

## 11. Scope (proposed)

| # | In scope (proposed) |
|---|---|
| PS1 | `src/run.ts --profile <auto\|engine\|mechanical\|docs\|fix>`, handed to the loop as `profile`. With no flag the loop's own default applies (`auto`), or a `profile` from `--config`. The flag beats `--config`. `--config` may carry `rowProfiles`, `models`, `efforts` (proposed). |
| PS2 | The loop is given `pluginRoot` = the plugin's path inside the sandbox (`/home/agent/plugin`) and `pushEachStage: false`; the plugin's `scripts/` folder is copied into the sandbox beside `.claude-plugin/` and `hooks/`, so a light build can run `scripts/affected-tests.mjs` (proposed). |
| PS3 | Serial by default: the `parallel` the loop is given runs its stages one after another, so one `claude` process runs at a time. `--parallel-lenses` restores side-by-side lenses. A serial stage's share of the remaining `--max-cost` is 1 (proposed). |
| PS4 | Push after each stage: after a stage whose ledger row reads `ok`, a run without `--result-tag` or `--verify-gate` pushes the branch the loop has checked out, by the same spelled-out, never-forced push the run ends with, never `main`, `master` or the remote's default branch. A failed push here is logged and the run goes on. With `--verify-gate` there is none, so a run whose `end` gate is not ok still pushes nothing (SoT 7.5) (proposed). |
| PS5 | Resume: a run that a usage limit, a cap, a failure or an interruption ended, and that pushed a branch, names that branch and the command that resumes it (the same arguments plus `--branch <b> --task <id>`, quoted for bash, or for PowerShell on Windows) in its last log line. `--branch <feature branch>` clones that branch, and the loop resumes from its `.build-loop/<id>.json` (proposed). |
| PS6 | The `--verify` gate after `fix:batch:r1`, the batch fix: it is not a row's gate, so it carries no task id (label `gate:batch-fix1`, moment `batch-fix1`) (proposed). |
| PS7 | The eval's runs keep Part B's baseline: every cell runs with `--parallel-lenses --profile engine --no-gate` (proposed). |
| PS8 | `src/usage.ts`: `probe` reads the 5-hour and 7-day utilization from `GET https://api.anthropic.com/api/oauth/usage` with the OAuth token in `~/.claude/.credentials.json` (on a 401, one `claude -p --model haiku --strict-mcp-config ok` to refresh it, then one retry); `gate` (`canStart`) applies PD2 and PD7; `log` and `stats` read `<runs>/sessions.tsv`. The token is never printed, logged or written (proposed). |
| PS9 | `src/run.ts` gates before it opens a ledger: a `wait` ends it with exit 3 and nothing written; `unknown` (no usage reading) is a log line and the run starts (PD4). `--no-gate` skips the gate and every probe. After the run, one row goes to `<runs>/sessions.tsv` with the window before and after when a probe worked (proposed). |
| PS10 | `src/watch.ts`: gate (for the run's rows and the profile `src/run.ts` will count: `--profile`, else `--config`'s), start `src/run.ts`, and after a usage limit, a cap, an interruption or a gate refusal, wait (until `resets_at` + 2 min after a limit, unless the gate then says `ok`: a 429 with room left in the window is a throttle, not a spent window) and start it again with `--branch <b> --task <id>` read from the last line that run printed. When a run so resumed exits 0 and the first run was given `--tasks n`, it starts the first arguments again with `--tasks` lowered by the rows already closed (the sum of the `rows closed: <k>` lines the runs printed); that start counts as a restart. It stops at exit 0, exit 2, a failed run, or `--max-restarts` (default 3). One watchdog at a time, by a lockfile in `<runs>/`. It never pushes or merges (proposed). |

## 12. Invariants (proposed)

| # | Invariant (proposed) | Enforced by |
|---|---|---|
| PI1 | A mid-run push never forces and never targets a protected branch; it uses the url and a refspec spelled out on both sides, as the final push does. | one function for both pushes; a test reads the refspec of every push |
| PI2 | With `--result-tag` or `--verify-gate` nothing is pushed before the loop ends. | a test counts the pushes of a `--result-tag` run and of a `--verify-gate` run |
| PI3 | Without `--parallel-lenses`, no two stage processes overlap. | a test reads the fake sandbox's timeline |
| PI4 | The eval baseline (Part B) is unchanged by Part C: its runs pass `--parallel-lenses --profile engine --no-gate`. | `EVAL_RUN_FLAGS` in `src/score.ts` and a test |
| PI5 | The OAuth token never appears in any output, log line or file the harness writes. | `src/usage.ts` never puts it in a message; a test reads every output of a probe |
| PI6 | The watchdog reads only what `src/run.ts` printed (exit code, the limit line, the `rows closed:` line, the resume line), never a ledger field. | `src/watch.ts`; a test |

## 13. Decisions (proposed)

| # | Decision (proposed) | Why |
|---|---|---|
| PD1 | No `--resume` flag yet. | The branch that holds the work is in the log, not the ledger, and SoT D8 says not to parse a log line into a field. The printed command does the same job. |
| PD2 | The usage-window prior per profile is mechanical 5%, fix 5%, docs 2%, batch review 29%, engine 25%, replaced by the median of logged real costs once one run of that profile is logged; a session starts only if current% + estimate <= 100. | Measured on another project, 2026-12-14 (claude-skills `docs/task-profiles.md`). The batch review's 29% replaced 8% on 2026-12-15: one measurement, the batch review of six PRs in that project (the fixer after it took 12%). Built in PS8. |
| PD3 | PRs merge with merge commits only: `gh pr merge <N> --merge`. | Alon, 2026-12-14. |
| PD4 | No usage reading (no credentials, an error, an unknown shape): the gate says `unknown` with the log-based estimate. `src/run.ts` starts anyway, with a log line; the watchdog, after a limit with no `resets_at`, polls every 10 minutes and restarts once the gate says ok, or 5 h 2 min after the limit. | Blocking every run on an endpoint the harness does not own would stop all work when it changes; after a limit the 5-hour window has turned over by then. |
| PD5 | `utilization` is read as a percent (0 to 100), as the owner's earlier usage gate in another project reads it. Checked on 2026-12-14: `node src/usage.ts probe` read 65.8% where an independent reading on the same account in the same minute showed 66%. Not checked against a document. | The endpoint is not documented. |
| PD6 | The logged median counts only rows that ended `done` with both readings, per task (the delta over the row's task count). Profile `auto` uses the engine prior until it has its own. | A cut run's delta is not a task's cost; `auto` may pick engine. |
| PD7 | The gate also says `wait` when the 7-day (weekly) window is at or above a threshold, 98% by default, set by `HARNESS_WEEKLY_MAX` (a number from 0 to 100). That `wait` names the weekly window and carries its `resets_at`. No 7-day reading: the weekly check is skipped and the 5-hour rule alone decides (proposed). | A spent weekly limit outlasts any 5-hour reset: a watchdog that waited only on the 5-hour window would burn its restarts against it. |
