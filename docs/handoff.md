# Handoff log

Newest entry first. Rules: [CLAUDE.md](../CLAUDE.md) · Tasks: [TODO_WORKFLOW.md](../TODO_WORKFLOW.md) · Contract: [SOURCE_OF_TRUTH.md](../SOURCE_OF_TRUTH.md)

## Reusable patterns

None recorded yet.

## Log

### 2026-12-26 — Content audit: status, citations and the bundle route

On `fix/content-audit-docs`. There is no TODO row for this work, and no code behaviour changed.
Confirmed: Alon confirmed Part C, so its `(proposed)` marks are off in the SoT and the roadmap, and the section headings lost the word (the links in `TODO_WORKFLOW.md` follow).
Fixed: the build status of Parts A and B, SoT N7, EI2 (four folders are copied in) and D1. SoT line-number citations are now symbol names, read at harness `a9e8f5f`, `2052869` and `cefac23` and claude-skills `88f7761`. `CHANGELOG.md` runs to 2026-12-25.
Added: README steps for running the bundled eval tasks from `fixtures/build-loop-fixture.bundle`. Checked with real git against a local repo and a stand-in for `sbx`: the bases and goldens resolve and the copied tasks are accepted. The checkers' exit codes were canned, so a real `validate` from a copy is still to be done.
Left for Alon: the mark in SoT 7.5 (a gate after a fix stage with no result) is Part B's and still waits for an answer. The roadmap still cites line numbers, which hold at the commits it names.

### 2026-12-25 — Prepared for going public

On `feature/public-release-prep`. No TODO row, and no code behaviour changed.
Added: the MIT `LICENSE`, `description`, `license` and `repository` in `package.json`, and `assets/architecture.svg` with its light twin. `README.md` is rewritten for outside readers. Its phase table is gone; the phases are in `docs/phase-1-audit.md` section 6 and in `TODO_WORKFLOW.md`. From that table, the Phase 4 exit check: passed 2026-12-08, run `20261208T121611661Z-32012` built fixture row 1.2 in 2.8 min for $3.44 over 10 stages and pushed `feature/slug` at 40acc94.
Scrubbed: another project's name and a local path, in `src/usage.ts` (a comment), `SOURCE_OF_TRUTH.md` PD2 and PD5, `docs/phase-1-audit.md` and `docs/task-profiles.md`.
Reworded: the storage clause of SoT EI2 now rests on sandbox isolation. The public release is published from a fresh repository with no earlier history.

### 2026-12-25 — Audit: the watchdog's signals, limit wording, stage settings, verify stage tests

On `feature/harness-audit-improvements`. There is no TODO row for this work. Read against SoT PS4, PS5 and PS10 and Roadmap section 20; neither file was changed.
Fixed: a signal to `src/watch.ts` alone used to end it at once, leaving a run that died later without stopping its sandbox. It now stops the run, waits for it and frees the lock last. `src/run.ts` takes any "You've hit your ... limit" from claude as a limit ("weekly limit" was read as a dead stage, and the run exited 0). Its "nothing was pushed" line is printed only when that is true.
Added: `CLAUDE_CODE_AUTO_COMPACT_WINDOW` 300000 in `vm/stage-settings.json`, and tests for the loop's verify stage and for reading a harness ledger with `improve.mjs`. Neither needed a change in `src/`.
`npm test` against claude-skills `main` at `19d55b6`: 114 pass, 0 fail (Linux, Node 24.24.0). No real sandbox was started and no model was called by a run.
Left for Alon: SoT PS10 and Roadmap section 20 say an interrupted run is restarted, and do not say what a signal to the watchdog itself does. The 300k window is in neither file, and it applies to the eval's runs too. The verify stage has still not run in a real sandbox. A signal while `sbx create` is running can leave a sandbox behind (`src/run.ts` stops only one that is up).

### 2026-12-24 — Version 0.1.0 (no tag, no release)

`package.json` has a version for the first time, and `CHANGELOG.md` lists what `main` holds at PR #19. No code changed. alon-skills goes to 3.4.0 in its own PR.
`npm test` against claude-skills `main` at `a4b822e`: 102 pass, 0 fail (Linux, Node 22.23.5; CI runs Node 24).
Left for Alon: the tag and the release. The build loop's new verify stage (claude-skills #53) has not been run through the harness in a real sandbox.

### 2026-12-15 — Roster removed

Alon decided to remove the tracker (claude-skills `mods/workflow-watch`) and the harness roster that imports from it. Removed here: `src/roster.ts`, `src/roster-page.ts`, `src/roster-view.ts`, `src/plugin-cards.ts`, `test/roster.test.ts`, `test/roster-exit-check.mjs`, the roster test in `test/run.test.ts` and the `roster` npm script. claude-skills `scripts/tracker.mjs --ledger` is the single viewer. `runs/sessions.tsv`, `src/usage.ts` and `src/watch.ts` stay.

### 2026-12-14 — Part C: fixes from the PR #16 review (proposed, not confirmed)

On `feature/task-profiles`, not pushed. This entry corrects two lines of the C.2 to C.4 entry below. The gate does read the weekly window now (PD7), and the PD5 scale check was done on 2026-12-14 (see PD5). Neither is left for Alon.
Fixed, docs first in each case: with `--verify-gate` there is no push after a stage (PS4, PI2); the watchdog no longer sleeps to the reset after a 429 when the gate says there is room, and it gates with `--config`'s profile (PS10); the resume command is quoted for PowerShell on Windows (PS5); a cut `--tasks n` run gets its remaining rows started once the resumed row is done, counted from a new `rows closed: <k>` line (PS10, PI6). The `--help` text of `src/run.ts` and `docs/task-profiles.md` now describe the weekly check.
Left for Alon: a follow-up run with `--tasks <left>` starts from the first arguments' branch. Rows closed earlier exist only on their own branches, so whether the planner skips them there depends on how their TODO rows read on that branch. This hasn't been tried against the real loop.

### 2026-12-14 — Part C, tasks C.2 to C.4: usage gate, session log, watchdog, docs (proposed, not confirmed)

On `feature/task-profiles`, not pushed. SoT PS8 to PS10, PI5, PI6, PD4 to PD6 and Roadmap §20 were written first, all `(proposed)`.
Built: `src/usage.ts` (probe, gate, `runs/sessions.tsv`, log, stats), the gate and session row in `src/run.ts` (exit 3 on wait, `--no-gate`), `--no-gate` in `EVAL_RUN_FLAGS`, `src/watch.ts`, and `docs/task-profiles.md`.
Tests run: `test/usage.test.ts` 8 pass, `test/watch.test.ts` 8 pass, `test/run.test.ts` 55 pass and 1 skipped (Linux only), `test/eval.test.ts` 26 pass. The full suite was not run.
Left for Alon: the `utilization` scale is assumed to be 0 to 100 (PD5), so check one `node src/usage.ts probe` against `/usage`. The gate ignores the weekly window.

### 2026-12-14 — Part C, task C.1: task profiles in `src/run.ts` and `src/loop.ts` (proposed, not confirmed)

On `feature/task-profiles`, not pushed. Part C of the SoT and the roadmap is marked `(proposed)` throughout. Built: `--profile`, one stage at a time by default, `--parallel-lenses`, the plugin's `scripts/` copied in, `pluginRoot` and `pushEachStage: false` for the loop, a push after each `ok` stage (none with `--result-tag`), the `resume:` line, `gate:batch-fix1` for the batch fix, and `EVAL_RUN_FLAGS` (`--result-tag --parallel-lenses --profile engine`) for the eval.

Tests run: `test/run.test.ts` 53 pass, 1 skipped (Linux only), and `test/eval.test.ts` 26 pass, against claude-skills `feature/task-profiles`. Before this work, 20 run tests already failed against that branch, because its `auto` default reads the fake's "Fix slugify" row as `fix`. The test helper now pins `--profile engine --parallel-lenses` for the older tests.

Left for C.2: `src/usage.ts`, the usage-window gate (SoT PD2). Left for C.3: `src/watch.ts`, which reruns the `resume:` command. Left for C.4: `docs/task-profiles.md`. No `--resume` flag (SoT PD1). The ledger reason "nothing pushed" stays word for word because `src/score.ts` reads it, even though a run without `--result-tag` may by then have pushed after a stage.

### 2026-12-13 — Task 6.4: the three checkers proved by `eval validate` in a real sandbox (built and U3 measured 2026-12-10)

On `feature/phase-6-eval`, after `origin/main` at `3f9278d` was merged into it (`81f9e59`, a merge commit, no conflict; its tree is `main`'s tree `e77ea20`). One sandbox was booted, for the U3 probe, on Alon's yes. No model was called, and nothing was pushed in this repo when this was written. The fixture was only read (`git ls-remote`, `gh api` protection reads, one clone into a temp folder), and its refs and protection were the ones the 6.3 entry below records. Nothing changed in claude-skills, and audit section 7 is as it was.

On 2026-12-13 a second sandbox was booted, for `eval validate`, on Alon's yes. It proved T1, T2 and T3 (see "`eval validate`, 2026-12-13" below). No model was called, nothing was pushed, and the fixture's refs read the same before and after.

The row reads `[MERGED/DONE]` for the squash that lands it: the branch was pushed at `f6cf937` and opened as #15 on Alon's yes on 2026-12-13, and squash-merged into `main` on a second yes the same day.

| Commit | What |
|---|---|
| `2864437` | TODO row 6.4 set to `[IN PROGRESS]` |
| `6720563` | the design, changed before the code: `SOURCE_OF_TRUTH.md` first, then `ARCHITECTURE_ROADMAP.md` |
| `9466f36` | `evals/tasks/T1`, `T2`, `T3`: a `task.json` and a `check.mjs` each |
| `a89119d` | `src/score.ts` |
| `60d8070` | `src/eval.ts` with `validate` and `score`; `test/fake-sbx.mjs` takes a list of answers for plain commands |
| `634dd4d` | README: "Scoring a run" |
| `3b3bcc6` | `evals/tasks/T1`, `T2`, `T3`: a `validated.json` each, as `eval validate` wrote them on 2026-12-13 |

**What the design gained (`6720563`).** Alon approved these as D1 to D12 in the session. Two of them change a score, and both are marked.

| Where | What |
|---|---|
| SoT 7.2 | `task.json` also holds `kind` (`bugfix` or `feature`), `verify` as `{ test, lint }`, and `underTest` |
| SoT 7.6 | a check that could not be read is `null`; `solved` is false if any of K1 to K6 is false, otherwise `null` if any is `null`, otherwise true. The scorer installs node and npm itself, whatever the task's `setup`. K2 reads the status token that opens the Status cell. K7 is `null` for a feature task |
| SoT 7.6, changes a score | the checkers use no case with U+212A or U+0130, read fixture rule 3.1 literally, and have no case with both arguments invalid |
| SoT 7.7 | each claim reads `wrong`, `pessimistic`, `ok` or `unchecked`. W4 takes a prefix of the base commit of 7 characters or more |
| SoT 7.8, changes a score | a run that ends `failed` with exit 1 after its loop ended and pushed nothing (the close stage failed, or `--verify-gate` held the push) is scored and not solved. Every other `failed` is lost |
| SoT 7.8 | the clone commit is read from the harness's own log line `sandbox ready: cloned at <hash>`; a run without that line, or at another commit, is refused |
| SoT EI3 | `validated.json` is written only on 1, 0, 1, and `eval score` refuses a task without it or with a changed checker or base |
| Roadmap 10, 11.2, 11.5 | the files, the two commands with their exit codes, four new rows for the scorer |

The `(proposed)` line in SoT 7.5 is as it was.

**What was built.**

| File | Holds |
|---|---|
| `evals/tasks/<id>/task.json` | the fields of SoT 7.2. T1: row 1.2, `base/1.2` at `0b89a32`, golden `claude-code-run-1.2`. T2: row 1.3, `base/1.3` at `283c36c`, golden `claude-code-run-1.3`. T3: T1 with `setup: []`. Caps 8 dollars and 20 minutes |
| `evals/tasks/T1/check.mjs`, `T3/check.mjs` | the same file twice: 65 cases on `slugify` (apostrophe titles, the other rules of section 2, I1 on every output, 9 values that are not strings) |
| `evals/tasks/T2/check.mjs` | 95 cases on `truncateSlug` (rules 3.1 to 3.4, I1, I2) and on `slugify` still holding |
| `src/score.ts` | `classify` (SoT 7.8), `scoreSandbox` (refuses any name that does not start with `score-`), `runChecks` (K1 to K9), `readClaims` and `pairClaims` (W1 to W7), `costOf`, `scoreRun` |
| `src/eval.ts` | `validate [--task <id>]` and `score <run id> --task <id> [--wave <name>]`; `run` and `report` exit 2 and name their task |

A checker is called as `node check.mjs <path of a clone>`. It exits 0 when every case holds, 1 when one does not (or the module is missing, does not load, or lacks the function), and 3 for an error of its own.

**Commands run, and what they gave.**

| Command | Result |
|---|---|
| `git ls-remote https://github.com/alonbaron/harness-fixture.git` and `gh api` reads of the protection on `main`, `base/1.2`, `base/1.3`, `feature/slug` | the refs and the settings of the 6.3 entry, unchanged |
| each checker on small modules written by hand (not fixture code) | T1: 65 of 65 hold on a module that follows the rules, 18 fail on one that keeps the apostrophe. T2: 95 of 95 hold, and a module with no `truncateSlug` fails. No path argument: exit 3 |
| `node --test test/eval.test.ts`, three runs | 26 tests, 26 pass each time, in 228 s, 299 s and 394 s |
| `node --test "test/*.test.ts"`, once, with nothing else running | 124 tests: 123 pass, 0 fail, 1 skipped (the process-group test, skipped on Windows). 892 s. The 0.05 minute cap test passed |
| The same, once, on 2026-12-13 after the validate run and with the three `validated.json` in place | 124 tests: 123 pass, 0 fail, 1 skipped (the same one). 240 s. The 0.05 minute cap test passed. Why it took 240 s and not 892 s was not looked into |
| `sbx create --no-progress --name u3-probe-<stamp> --skills off claude`, then `sbx ls` an hour later | both exit 1: `failed to get listener for main ttrpc endpoint: remove …\sandboxd\containerd\containerd.sock.ttrpc: The file cannot be accessed by the system.` |
| On Alon's yes, in the Terminal panel: `Rename-Item` of `%LOCALAPPDATA%\DockerSandboxes\sandboxes\state\sandboxd\containerd` to `containerd.stale-20261210b` | `sbx ls` then exits 0 with "No sandboxes found". It is the third folder set aside this way; none was deleted |
| The U3 probe: one sandbox, `u3-probe-20261210t202550`, seven commands, removed at the end | a new sandbox has neither node nor npm. After the harness's node line (21 s, node 24.23.0), `sudo apt-get install -y -qq npm` exits 0 in 22 s and gives `/usr/bin/npm` 11.21.3, and `npm test` exits 0. That is the command the code already held, so `NPM_SETUP` and the two `setup` arrays did not change. The table is in Roadmap 9.4 |

The EI1 test is in `test/eval.test.ts`: `src/run.ts` writes a ledger against the stand-in in which every stage reports success, the checker is made to exit 1, and the score row reads `solved: false` with W7 `wrong`. Its claims and its checks are two objects.

**`eval validate`, 2026-12-13.** `node src/eval.ts validate`, from this folder, on Alon's yes. Exit 0, "3 of 3 task(s) proved", 401 s. One sandbox, `score-validate-20261213t125244`, with `Workspace: -` and `Configured host mounts: none`, removed at the end. The full table is in Roadmap 9.4 under "U6, measured".

| Task | Base | Golden | Golden with `src/slug.js` from the base | The golden as a result |
|---|---|---|---|---|
| T1 | exit 1 (18 of 65 cases fail) | exit 0 (all 65 hold) | exit 1 (18 of 65 fail) | K1 to K9 yes, solved yes |
| T2 | exit 1 ("1 failure(s) over 0 case(s)") | exit 0 (all 95 hold) | exit 1 (the same line) | K1 to K6 yes, K7 `?` (null for a feature row), K8 and K9 yes, solved yes |
| T3 | exit 1 (18 of 65) | exit 0 (all 65) | exit 1 (18 of 65) | K1 to K9 yes, solved yes |

Before it could run, `sbx ls` exited 1 with the `containerd.sock.ttrpc` error of 2026-12-10. On Alon's yes the `containerd` folder was renamed to `containerd.stale-20261213` in the Terminal panel, and `sbx ls` then exited 0. It is the fourth folder set aside this way; none was deleted. The daemon had last worked on 2026-12-10, so it may need the same rename after each restart of this PC. That cause is a guess: nothing here measured it.

**Not done.** Nothing of task 6.4 itself. No eval run has been made, and no real run has been scored.

**Not verified.**

- T2's checker against a `truncateSlug` that exists and is wrong, on a real tree. Its two failing legs ran no case, which is read as the base having no such function (Roadmap 9.4 says why; the checker's `FAIL` line was not kept). Hand-written modules are the only wrong ones it has met.
- A check that reads `no` in a real sandbox. Every check on the three goldens read yes, or null for T2's K7.
- `eval score` in a real sandbox: reading a run's tag `eval-<run id>`, the claims W1 to W7 against a real ledger, a lost run. No run made with `--result-tag` exists yet.
- How the 345 s before T1's file split between the create, the installs, the clone and the legs.

**Worth knowing.**

- `3f5f1bf` stored `ARCHITECTURE_ROADMAP.md` with CRLF line ends and one stray carriage return, so that commit and the U6 commit after it each show the whole file as changed. The U6 commit puts it back to LF. Against `main` the file's diff is only the lines that changed.
- `test/eval.test.ts` is slow here: four to six and a half minutes on its own. Each call of the stand-in is a new node process, and a scored run makes dozens.
- `NODE_SETUP` and the exit-line wrapper are copied into `src/score.ts`, since `src/run.ts` is a script and exports nothing. A test fails if the two texts drift apart.
- The checker's hash is taken over its text with CRLF turned to LF, so a checkout on Windows and one on Linux give the same hash.
- The stand-in keeps its call counter for a `--verify` command under a name made of lowercase letters only, so `check-T1` and `check-T3` share one counter. A validate test should use one task.

**Left for 6.5.**

- `scoreRun` takes `earlierNoResult`, the count of earlier runs of the same cell that were lost to a stage with no result document. `eval score` always passes 0. The driver has to count it, or the "second time in a cell" rule of SoT 7.8 never fires.
- The score row's `fingerprint` is `null`. The driver fills it (SoT 7.4).
- A run is scored only if it was started with `--result-tag`, and W1, W2, W3 and W6 need `--verify` given twice, with the task's own `verify.test` and `verify.lint` strings: the scorer finds each gate command by its text.
- `eval score` checks `validated.json` against the checker and the base on every call. The driver should run the same check once before it spends anything.
- `NPM_SETUP` and the `setup` of T1 and T2 are one string in three places; a test holds them equal. The image's npm is 11.21.3 today and apt also offers `npm-12`, so a later image may give another version.

### 2026-12-10 — Task 6.3 done: two base branches in the fixture, protection on three branches

On `feature/phase-6-eval`, after `origin/main` at `cce7c8b` was merged into it (`9b4cbb6`, a merge commit). The merge conflicted in `docs/handoff.md` and `test/run.test.ts`. Both were resolved to `main`'s side, because the branch's tree was the tree of `cefac23`; the merge commit's tree is `main`'s tree, `34fdd96`. No code changed in this task. No real run: no sandbox was started and no model was called. Nothing was pushed in this repo when this was written. Nothing changed in claude-skills, and audit section 7 is as it was.

Five changes were made in `alonbaron/harness-fixture`, each on its own yes from Alon in the session. He approved the settings as a table before the first of the three protection changes.

| # | Change | Command | Read back |
|---|---|---|---|
| 1 | `base/1.2` at `0b89a32a42e03a1a601349000e1931d8c9c651c3` | `gh api -X POST repos/alonbaron/harness-fixture/git/refs -f ref=refs/heads/base/1.2 -f sha=0b89a32a42e03a1a601349000e1931d8c9c651c3` | `git ls-remote`: the ref at that commit |
| 2 | `base/1.3` at `283c36cbfd35e0d93f4da6c563429ca809adb031` | the same with `refs/heads/base/1.3` and that sha | `git ls-remote`: the ref at that commit |
| 3 | protection on `base/1.2` | `gh api -X PUT repos/alonbaron/harness-fixture/branches/base/1.2/protection --input <body>` | `gh api …/branches/base/1.2/protection` |
| 4 | protection on `base/1.3` | the same for `base/1.3` | the same |
| 5 | protection on `main` | the same for `main`, with `lock_branch` false | the same |

Why the API and not a push: `POST …/git/refs` is GitHub's "Create a reference". Moving a ref is another endpoint (`PATCH …/git/refs/{ref}`), which was not called. A push needs a clone, and a push that is not forced moves a branch that exists when it can fast-forward. Before each create, `git/matching-refs` was read for the name and gave `[]`. No clone of the fixture was made.

The body sent for a base. The body for `main` differs in `lock_branch` alone:

```json
{
  "required_status_checks": null,
  "enforce_admins": true,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": false,
  "lock_branch": true,
  "allow_fork_syncing": false
}
```

What GitHub stored, read with `gh api` after the last change:

| Field | `base/1.2` | `base/1.3` | `main` | `feature/slug` |
|---|---|---|---|---|
| `lock_branch.enabled` | true | true | false | 404 "Branch not protected" |
| `enforce_admins.enabled` | true | true | true | |
| `allow_force_pushes.enabled` | false | false | false | |
| `allow_deletions.enabled` | false | false | false | |
| `allow_fork_syncing`, `required_linear_history`, `block_creations`, `required_conversation_resolution` | false | false | false | |
| `required_signatures.enabled` (not sent; GitHub reports it) | false | false | false | |
| `required_status_checks`, `required_pull_request_reviews`, `restrictions` | no such key | no such key | no such key | |

The fixture after the last change, by `git ls-remote https://github.com/alonbaron/harness-fixture.git`:

| Ref | Commit | Against the reading before the task |
|---|---|---|
| `HEAD`, `refs/heads/main` | `0b89a32a42e03a1a601349000e1931d8c9c651c3` | the same |
| `refs/heads/base/1.2` | `0b89a32a42e03a1a601349000e1931d8c9c651c3` | new |
| `refs/heads/base/1.3` | `283c36cbfd35e0d93f4da6c563429ca809adb031` | new |
| `refs/heads/feature/slug` | `1ec8091f405ea407f260c63a1493f2c2c6ee6e8d` | the same |
| `refs/tags/claude-code-run-1.2` | `283c36cbfd35e0d93f4da6c563429ca809adb031` | the same |
| `refs/tags/claude-code-run-1.3` | `665e2d885fe21792c729240b07d75559272100f0` | the same |
| `refs/tags/harness-run-1.2` | `40acc944cc2f8daedfff90d7c1cea5267ed3c51d` | the same |
| `refs/tags/harness-run-1.2-20261209` | `be725202b370022c1cd829e4235e0c212b905f92` | the same |
| `refs/tags/harness-run-1.2-20261210` | `ee42966c48a7fa154f78bb9a2d2774fae749e6a2` | the same |

Also read: `gh api …/rulesets` gives `[]`. The repo is private and owned by a user account. It has one collaborator, the owner, with admin rights; no deploy key, no webhook and no Actions workflow.

What GitHub's docs say about these settings, read on 2026-12-10 ("About protected branches", "Managing a branch protection rule", and the REST page for branch protection):

- A rule by default disables force pushes to the branch and prevents its deletion.
- A rule's restrictions do not apply to people with admin permissions unless "Do not allow bypassing the above settings" is on. That is `enforce_admins`.
- "Allow force pushes" sits under the heading "Rules applied to everyone including administrators". "Allow deletions" is the next step on that page; the page does not say that the heading covers it.
- A locked branch is read-only, no commit can be made to it, and it cannot be deleted. The lock is one of the settings above the bypass switch, so it binds the owner only with `enforce_admins` on.
- Restricting who can push exists only for repos an organization owns. This repo's owner is a user, so `restrictions` is null.
- Protected branches on a private repo need GitHub Pro or more. The three PUTs were accepted.

What can still push, by those docs:

| Branch | After task 6.3 |
|---|---|
| `base/1.2`, `base/1.3` | Nothing. A repo admin can change or remove the rule first, and then push. |
| `main` | A push that is not forced, and a PR merge, by anyone with write access. No force push, no deletion. |
| `feature/slug` | As before: a push, a forced push, a deletion. A run without `--result-tag` pushes to it. |

| File | What changed | Commit |
|---|---|---|
| `TODO_WORKFLOW.md` | Row 6.3 set to in progress. | `ea72a21` |
| `SOURCE_OF_TRUTH.md` | 7.1: the fixture row names the two bases. 7.2: the bases read "made in task 6.3", not "pushed". EI4: what the protection is, in place of "`main` is unprotected today". | `36e5f5c` |
| `ARCHITECTURE_ROADMAP.md` | 9.1, M10: the two bases, the protection as read back, and what was there before. 9.3, F2: a clone as R2 makes it now brings the two bases too. | `36e5f5c` |
| `TODO_WORKFLOW.md` | Row 6.3 reads finished, pending merge, with what was done. | `fa660bd` |

One place where the design and the task differ: the design said the bases would be pushed. They were made through the API, for the reason above. SoT 7.2 and the TODO row say so now. EC3 keeps its wording: it is the record of what Alon was asked.

Tests, with `node --test "test/*.test.ts"` at `fa660bd`, run twice:

| Run | Tests | Passed | Failed | Skipped | Time |
|---|---|---|---|---|---|
| 1 | 98 | 96 | 1 | 1 | 752 s |
| 2, with this entry in the tree, not yet committed | 98 | 97 | 0 | 1 | 686 s |

The count on record is 98 tests, 97 passed, 1 skipped, in 125 s. The machine was five to six times slower in this session; why was not looked into. The test that failed in run 1 is `test/run.test.ts:177`, "--max-minutes: the stage that ran out of time is stopped and the run ends as a time cap". It gives a run a cap of 0.05 minutes and expects the cap to be reached during the scout stage. In run 1 the log read `stopped: --max-minutes 0.05 reached (0.1 min elapsed); plan not started`: the 3 s were gone before the first stage. That it failed on the machine's speed and not on this task is inferred: the diff against `main` is doc files, no test reads them, and run 2 passed on the same commit. The test was not changed. It will fail again on a machine this slow.

Not done, or not verified:

- No push, forced push or deletion was tried against a protected branch. Alon asked for the settings to be read back and not tested. That GitHub refuses such a push is what its docs say.
- The account's plan was not read: `gh api user` gave no plan field. That the plan allows protection on a private repo is inferred from the three PUTs being accepted.
- The read-back has no key for `required_status_checks`, `required_pull_request_reviews` or `restrictions`. That a missing key means off is inferred.
- Whether a GitHub App is installed on the repo was not read. The count of who can push is collaborators and deploy keys.
- The README says a stage holds the same GitHub credential as the harness and can run `git push` itself. So a stage could still land a push that is not forced on the fixture's `main`. Whether that credential can change a branch's protection was not looked at.
- `base/1.3` and the tag `claude-code-run-1.2` are the same commit, `283c36c`: T2's base is T1's golden.
- The line in SoT 7.5 marked `(proposed)`, a gate for a fix stage that came back with no result, still has its mark. Alon has not answered it.
- No review ran on this diff. It is docs only.
- Nothing of this task was on origin when the entry was written: `origin/feature/phase-6-eval` was at `2856ac0`, and there was no PR. It was pushed at `3c536d8` and opened as #14 on Alon's yes, and squash-merged into `main` on a second yes, the same day. Row 6.3 reads merged for the squash that lands it.

Left for 6.4: the bases for `task.json` are `base/1.2` at `0b89a32a42e03a1a601349000e1931d8c9c651c3` (T1 and T3) and `base/1.3` at `283c36cbfd35e0d93f4da6c563429ca809adb031` (T2); the goldens are the tags `claude-code-run-1.2` (`283c36c`) and `claude-code-run-1.3` (`665e2d8`). Both bases are locked, so nothing in 6.4 can push to them, and nothing should try. `eval validate` boots a real sandbox and needs Alon's yes (EC11). The note for 6.4 in the entry below still holds: count stages from rows whose stage is not `gate`, read `exit: null` as unchecked, SoT 7.8 has no class for a failed close, and the gate's commands for T1 and T2 need `npm` on PATH in the sandbox (U3).

### 2026-12-10 — Task 6.2 built: `--verify` and `--verify-gate`, U7 settled, R9 closed

On `feature/phase-6-eval`, after `origin/main` at `6f7db74` was merged into it (`310d1fc`, a merge commit, no conflict). No real run: no sandbox was started and no model was called. Nothing was pushed when this was written. Nothing changed in claude-skills, audit section 7 is as it was, and `package.json` is untouched.

Alon answered two questions in the session, and both went into `SOURCE_OF_TRUTH.md` before any code:

| Question | Answer | Where |
|---|---|---|
| U7 showed that a gate row with `usd` 0 alone makes the roster mark the run's turn and token totals as lower bounds. Add `turns` 0 and zero tokens? | Yes. | SoT 7.5, ED5 |
| A run with no `--task` whose planner picked no row has no task for the label `gate:<task>:end`. Run the end gate anyway? | Yes, labelled `gate:end`. | SoT 7.5 |

| File | What changed | Commit |
|---|---|---|
| `TODO_WORKFLOW.md` | Row 6.2 set to in progress. | `6400c01` |
| `SOURCE_OF_TRUTH.md` | 7.5: the row's zeros, what reads null, the end gate's label, the fix gate. ED5: why `turns` and tokens are 0. | `82dea4c` |
| `ARCHITECTURE_ROADMAP.md` | 11.5: the gate's failure paths as built, with four new rows. 9.2: R9 says it is closed. | `82dea4c` |
| `src/run.ts` | `--verify` (repeatable) and `--verify-gate`. `gate()` at `:371`, `gateAfter()` at `:411`, the end gate at `:468`, the stop ahead of both pushes at `:475`. The header comment, which is the `--help` text, names both flags. | `4982c89` |
| `vm/run-stage.mjs` | Its header comment says the gate uses `command` too. No code changed. | `4982c89` |
| `test/fake-sbx.mjs` | Answers a `--verify` command: scenario keys `verify` (`exit`, `stopped`, `silent`, `then`), `shortstat`, `diffExit`. A fix stage with no entry gets a passing result; before, it got `{}`, which the loop cannot read, and no test had run a fix round. | `4982c89` |
| `test/run.test.ts` | Eleven tests added at the end. No existing line was changed: 259 lines added, none removed. | `4982c89`, `33b085a` |
| `test/roster.test.ts` | One test added at the end: 35 lines added, none removed. | `33b085a` |
| `test/exit-facts.mjs`, `test/exit-check.mjs` | `modelStages` leaves out rows whose stage is `gate`, and the exit check applies it where it reads the stage rows (`:61`), ahead of every check. | `33b085a` |
| `ARCHITECTURE_ROADMAP.md`, `README.md` | 9.4: U7 reads settled, with its table. README: a section "The gate", and the flags in "What one run does", "What crosses" and "Limits". | `b1a807b` |

What a run with `--verify` does, and nothing else:

| Moment | Row | What runs |
|---|---|---|
| A build stage returned `ok: true` | `gate:<task>:build` | Before the loop is handed the build's result: the runner is copied in again, then each command as `bash -lc <command>` in the clone through `vm/run-stage.mjs` with a 5 minute limit, then `git rev-parse HEAD` and `git diff --shortstat <clone commit>..HEAD`. |
| A fix stage came back, with a result or with none | `gate:<task>:fix<round>` | the same |
| The loop ended by itself | `gate:<task>:end`, or `gate:end` | the same, before the check for a failed close and before the push |
| `--verify-gate`, and the end gate is not ok | | `Stop("failed", 1)` at `src/run.ts:475`. The tag push is at `:485` and the branch push at `:490`, so neither is reached. The sandbox is stopped and kept. |

The row: phase `Gate`, key `g<n>`, `usd` 0, `turns` 0, tokens 0, no model, result `{ ok, moment, head, commands: [{ command, exit, timedOut, ms }], diff }`. A build that did not return ok gets no gate. A gate ends nothing and tells no stage anything.

How an exit code is read. The command is wrapped: `bash -lc "$1"; code=$?; printf '\nharness-gate-exit %s\n' "$code"; exit "$code"`. The harness takes a code only when that last line is there and `sbx exec` ended with the same code.

| What came back | `exit` | `timedOut` |
|---|---|---|
| the last line, and the same code from `sbx exec` | that code | false |
| 124 with the runner's `run-stage: stopped after` line on stderr | 124 | true |
| the host gave up on `sbx exec` after 5 minutes and 20 s | null | true |
| anything else: no last line, or a code that differs from it | null | false |

U7's answer, measured with the real `openLedger` at claude-skills `88f7761` (the table is in Roadmap 9.4): `ledger.mjs report` and the roster both draw gate rows with no error. Three things to know. The roster needs the zeros, or it marks the run's turn and token totals `≥`. The report counts gate rows as stages (17 for 14 model stages). And the report names a failed end gate as the place a session stopped, also when the session stopped for another reason: one run by hand read `stopped at gate:1.2:end (fail) - build blocked on 1.2: no npm`.

Tests, run on this branch with `node --test "test/*.test.ts"`: 98 tests, 97 passed, 1 skipped, 0 failed. It was run twice: in 144 s on the tree that became `33b085a`, and in 125 s at `b1a807b` with this entry and the TODO row on top. The skipped one needs process groups and runs on Linux only. No test failed on timing in either run. The count on record was 86. This task adds 12: eleven in `test/run.test.ts` and one in `test/roster.test.ts`.

Two checks that the new tests can fail, each made by hand and put back: with the stop at `src/run.ts:475` switched off, the `--verify-gate` test failed; with `modelStages` taken out of `test/exit-check.mjs`, the R9 test failed.

The wrapper was run by hand through the real `vm/run-stage.mjs` with this machine's Git Bash (GNU bash 5.3.15): `exit 3` gave the line `harness-gate-exit 3` and exit 3; output with no newline at its end still left the line on its own; `sleep 30` with a 1.5 s limit gave exit 124, the runner's stderr line and no last line; `exit 124` gave the line and 124, so a command that exits 124 by itself is not read as stopped.

Choices made here that the design did not spell out. Each is small, and each is Alon's to overturn:

- A fix stage that came back with no result still gets its gate, because it may have changed the tree before it stopped. This one is in SoT 7.5 marked `(proposed)`: it waits for Alon's word.
- The commands go through `vm/run-stage.mjs`, not a bare `sbx exec`, so the limit is kept inside the sandbox and the command's process group is killed with it. A host-side limit alone would leave a hung test running under the next stage.
- The wrapper's last line is how "`sbx exec` failed" is told from "the command failed". What `sbx exec` ends with when `sbx` itself fails is not on record, so a bare exit code could be either.
- A command stopped at its limit reads `exit` 124, not null. Roadmap 11.5 keeps "past its limit" apart from "no exit code", and W1 and W2 (SoT 7.7) ask whether the exit is 0.
- The end gate runs before the check for a failed close, so such a run still has its end row. The `--verify-gate` stop comes after that check, so the close's message is the one the run ends with.
- `--verify-gate` ends a run as failed on a gate that is not ok even when nothing would have been pushed, for example when the loop left `main` checked out. SoT 7.5 says "pushes nothing and ends `failed`" without an exception.
- A gate with a null `exit` is not ok, so `--verify-gate` stops the push when an exit code could not be read.
- A gate is not counted in "over N stage(s)" or in the run's cost and turns. Its ledger key is `g<n>`, not `s<n>`.
- A gate's limit is 5 minutes whatever is left of `--max-minutes`. The cap is checked when the next stage starts, as today, so the end gate can take a run past its cap by up to 5 minutes a command. Cutting a command short at the cap would make it read as timed out, which would be a false reading of the tree.
- The runner is copied in before a gate, and the stage after it gets its own copy as before: three more `sbx cp` per gate.
- `--verify-gate` with no `--verify`, and a `--verify` with no command or a blank one, are bad arguments (exit 2, before a ledger is opened).
- `head` is the full `git rev-parse HEAD`. The diff starts at the short hash the run logs as "cloned at".

Not done, or not verified:

- No run with the flags has been made against a real sandbox. That `bash -lc` finds `npm` there, that the wrapper's line comes back through `sbx exec`, and that the process group is killed at the limit are inferred from the stage runner's own behavior, which the 2026-12-08 run measured for `claude`.
- What `sbx exec` ends with when `sbx` itself fails was not measured. The tests stand in for it with a fake that ends with 1, 0 or 124 and prints no last line.
- The host giving up on `sbx exec` (the third row of the table above) has no test: it takes 5 minutes and 20 s.
- A stage has root in the sandbox the gate runs in. The gate reads what the owner's commands exit with there. It is not the held-out check; that is the scorer (EI1, ED2).
- The line numbers that the docs cite for `src/run.ts` are still those of `2052869`. The file is 520 lines now. The clone is at `:440`, the read of `refs/remotes/origin/HEAD` at `:451`, the tag push at `:485`, the branch push at `:490`.
- Nothing of this task was on origin when the entry was written: `origin/feature/phase-6-eval` was at `8abdd4c`, and there was no PR. It was pushed at `6bf1d0a` and opened as #12 on Alon's yes, and squash-merged into `main` on a second yes, the same day. Row 6.2 reads merged for the squash that lands it.
- The line in SoT 7.5 marked `(proposed)`, a gate for a fix stage that came back with no result, was merged with its mark. Alon has not answered it.
- No review ran on the diff. The session that built it was told to use no subagents.
- Found on `main` at `cefac23`, after the merge: the U7 test of `ledger.mjs report` asked for a gate median of exactly `0:00`. The report rounds the median to a second, so the cell reads `0:01` from 500 ms up, and a gate against the fake took 411, 424 and 444 ms when measured. The suite failed on that assertion once and passed on the next run, with no change between; the failed run's own cell was not captured, so that it read `0:01` is inferred. The test now checks the shape of that cell and the exact value of the others (branch `fix/gate-report-test-timing`, opened as #13 and squash-merged on Alon's yes, the same day).

Left for 6.3: push `base/1.2` at `0b89a32` and `base/1.3` at `283c36c` to `alonbaron/harness-fixture`, and turn on branch protection for them and for `main`. Each is outside this repo and needs Alon's yes. Read the fixture with `git ls-remote` first and compare with M10 (Roadmap 9.1). Nothing in 6.2 touched the fixture, and 6.3 needs nothing from 6.2.

Left for 6.4: count a run's stages and fix rounds from rows whose stage is not `gate`, and do not use the report's "stopped at" line for a run made with `--verify` (Roadmap 9.4, U7). An entry with `exit: null` is unchecked; one with `timedOut: true` and 124 is an exit that is not 0. SoT 7.8 has no class for a run that ends `failed` because its close stage failed (exit 1): its table names the missing result document, setup, the push, a limit and an interrupt. The gate's commands for T1 and T2 need `npm` on PATH in the sandbox, which is U3.

### 2026-12-10 — Task 6.1 built: `--result-tag`, and U4 settled

On `feature/phase-6-eval`, cut from `main` at `2bc2242`. No real run: no sandbox was started and no model was called. Nothing was pushed when this was written. Nothing changed in claude-skills, audit section 7 is as it was, and `package.json` is untouched.

U4's answer, measured with git 2.55.0.windows.3 alone on a bare repo in a scratch folder: a clone made with `--single-branch --no-tags --branch <b>` leaves no `refs/remotes/origin/HEAD`, even when `<b>` is the default branch. `git ls-remote --symref -- <url> HEAD` names the default branch on a `ref:` line. The tables are in Roadmap 9.4. The roadmap had named `ls-remote` as the way out, so the design did not change and `SOURCE_OF_TRUTH.md` was not edited.

| File | What changed | Commit |
|---|---|---|
| `TODO_WORKFLOW.md` | Row 6.1 set to in progress. | `541dedb` |
| `ARCHITECTURE_ROADMAP.md` | 9.4: U4 reads settled, with the measurement under the table. 11.5: the row on the narrow clone says what a run does now. | `fdc0226` |
| `src/run.ts` | `--result-tag`. The clone gets `--single-branch --no-tags`. The default branch is read with `git ls-remote --symref -- <url> HEAD`, and a run whose remote names none ends before its first stage, exit 2. The branch the loop left is pushed to `refs/tags/eval-<run id>`, not forced, and the log line reads `pushed tag eval-<run id> at <tip> to <url>, from <branch>`. The header comment, which is the `--help` text, names the flag. | `c51f44b` |
| `test/fake-sbx.mjs` | Answers `git ls-remote` with a `ref:` line and a commit line for HEAD, or with the scenario's `lsRemote` text. | `c51f44b` |
| `test/run.test.ts` | Five tests added at the end of the file. No existing line was changed: the diff is 79 lines added, none removed. | `c51f44b` |
| `README.md` | Steps 4 and 6 of "What one run does" and the phase table's row 6 name the flag. | `9cfe37b` |

What a run with the flag does differently, and nothing else:

| Step | Without the flag (today) | With `--result-tag` |
|---|---|---|
| Clone | `git clone --quiet [--branch <b>] -- <url>` | `git clone --quiet --single-branch --no-tags [--branch <b>] -- <url>` |
| Default branch | `git symbolic-ref --short refs/remotes/origin/HEAD` in the clone | `git ls-remote --symref -- <url> HEAD`; no `ref: refs/heads/<name>` line for HEAD ends the run, exit 2 |
| Push | `refs/heads/<branch>:refs/heads/<branch>` | `refs/heads/<branch>:refs/tags/eval-<run id>` |
| Never pushed | `main`, `master`, the default branch | the same |

Tests, run once on this branch at `c51f44b` with `node --test "test/*.test.ts"`: 86 tests, 85 passed, 1 skipped, 0 failed, in 71 s. The skipped one needs process groups and runs on Linux only. The count on record was 78, from `d4d4cfc`. At `2bc2242` the two test files declare 81 tests (29 and 52, counted in the files; the suite was not run on `main` this session), and this task adds 5. No test failed on timing in this run.

Choices made here that the design did not spell out. Each is small, and each is Alon's to overturn:

- With the flag the default branch always comes from `ls-remote`, also when no `--branch` is given and the clone would have `origin/HEAD`. One way to read it, not two.
- A remote that names no default branch stops the run before any stage. Git exits 0 for a detached HEAD and for a HEAD that names no branch (measured), so the exit code cannot be the test.
- The tag push has its own log line. `test/exit-facts.mjs:49` reads `pushed <branch> at <tip> to` as a branch push, and a tag push must not pass for one. A test holds that.
- `--result-tag` does not require `--branch`. Without one, git clones the remote's default branch alone.
- The rule for what is not pushed is unchanged. So a run whose loop built nothing and left the cloned base branch checked out, `base/1.2` for example, pushes a tag that sits at the base commit. K1 (SoT 7.6) reads that as no result, because the tag is not ahead of the base. Whether such a run should push nothing instead is open.

Not done, or not verified:

- No run with the flag has been made against a real sandbox or a real remote. The clone and the `ls-remote` were measured with this machine's git on a `file://` url. The git inside a sandbox was not looked at, and its version is not on record.
- Read from GitHub on this machine, apart from the scratch measurement: `git ls-remote --symref -- https://github.com/alonbaron/harness-fixture.git HEAD` printed `ref: refs/heads/main` for HEAD and `0b89a32…`. That the same command gives the same answer from inside a sandbox, with the sandbox's credential, is inferred.
- That git turns down a second push to a tag was measured on the scratch remote. GitHub was not tried: it would have meant a push to the fixture.
- The line numbers that the docs cite for `src/run.ts` are the file at `2052869` and were not rewritten. The file is 24 lines longer. The three that ED3, R2, R3 and U4 cite have moved: the clone from 347 to 353, the read of `refs/remotes/origin/HEAD` from 349 to 364, the branch push from 372 to 396. The tag push is at 391.
- The run row of the ledger does not say that a run used the flag (R10 is as it was). The tag's name follows from the run id.
- The branch had no upstream and no PR when the entry was written. It was pushed at `fd040bd` and opened as #11 on Alon's yes, and squash-merged into `main` on a second yes, the same day. Row 6.1 reads merged for the squash that lands it.
- No review ran on the diff. The session that built it was told to use no subagents.

Left for 6.2: `--verify <command>` (repeatable) and `--verify-gate` in `src/run.ts`, per TODO row 6.2, SoT 7.5, ED4 and ED5. The push now has two arms, the tag at `src/run.ts:387-394` and the branch at `:395-399`: with `--verify-gate`, a failed `end` gate has to stop both. `test/fake-sbx.mjs` answers every `exec` that is not a stage with exit 0 unless it is a push, so the gate's tests need a scenario key for a command's exit code. U7 and R9 are part of 6.2. The line numbers in TODO row 6.2's references and in SoT 7.1 are still those of `2052869`.

### 2026-12-10 — Phase 6 approved: EC1 to EC14 answered as recommended, task 6.0 done

Docs only, on `feature/phase-6-design`. No code, no real run, and nothing pushed when this was written. Nothing changed in claude-skills, and audit section 7 is as it was.

Alon's answer was "all as recommended" for EC1 to EC14, and he approved the design. No answer differs from its recommendation, so no decision, invariant, arm, step or number changed. Roadmap 13 holds as written: 9 runs in tranche 1 and 27 in tranche 2, and every figure that was an estimate is still marked as one.

| File | What changed | Commit |
|---|---|---|
| `SOURCE_OF_TRUTH.md` | Section 10: a fourth column, "Alon's answer", with "As recommended. Confirmed 2026-12-10." on each of the fourteen rows. The line above the table says a confirmed answer is not a yes to an action. | `1938a47` |
| `SOURCE_OF_TRUTH.md`, `ARCHITECTURE_ROADMAP.md` | The file intros, both Part B status lines, the Phase 6 row of SoT section 0, the lines that open SoT sections 8 and 9, and Roadmap 16 read approved. The roadmap's phase-plan link names the new audit note. | `d5999cd` |
| the same two | The `(proposed)` marks are off Part B: 19 in the SoT and 3 in the roadmap, and the three sentences that spoke of the mark are rewritten (the note under each Part B status line, and the opening of Roadmap 10). Three marks held more than the word and were reworded: `base/1.2` and `base/1.3` now read "a new branch, pushed in task 6.3", and EI4 says the protection of `main` is changed in task 6.3, on Alon's yes. Part A's one line on what the mark means stays. | `966d310` |
| `docs/phase-1-audit.md` | A note dated 2026-12-10 under the table in section 6, with the row-6 wording of Roadmap 16. Section 7 is not touched. | `a714a25` |
| `README.md` | A row "6. Evaluate" in the phase table: design approved, nothing built. | `a714a25` |
| `CLAUDE.md` | The status line, the reference line and the heading of the Phase 6 guard rails no longer say proposed. The six guard rails are as they were. | `b1eb45d` |
| `TODO_WORKFLOW.md` | The Phase 6 section reads approved. Rows 6.D and 6.0 were set to finished, pending merge, and read merged for the squash that lands them. | `b1eb45d` |

Two things were done that the step list did not spell out:

- The `(proposed)` marks came off the names inside Part B, not only the headers. `CLAUDE.md` says a mark is removed in the change that confirms it, and `c3a757c` did the same for Phase 5. It is one commit, `966d310`, so it can be dropped alone.
- Row 6.0 named `feature/phase-6-eval` as its branch. It was done on `feature/phase-6-design`, on Alon's instruction, and the row says so now.

Checked this day:

| What | Result |
|---|---|
| Both repos, after `git fetch --all --prune` | claude-skills on `main` at `88f7761`, clean, 0 behind and 0 ahead of `origin/main`. harness `main` at `2052869`, the same as `origin/main`; `feature/phase-6-design` at `89a3937` before this session, four commits past `main`, with no upstream. No open PR or issue in either. |
| The six facts the session was handed (the two repos, the commits, the two Part B's, the TODO rows, the headers and guard rails, audit section 6 and the README table) | each read and found as stated |
| The row-6 wording | copied from Roadmap 16 into the audit note, word for word |
| `(estimate)` marks in the roadmap | 9 before, 9 after |
| What `src/run.ts:347`, `:349` and `:372` hold | the clone, the read of `refs/remotes/origin/HEAD` and the push, as SoT ED3 and Roadmap 9.2 and 9.4 cite them |

Not done, or not verified:

- The branch had no upstream and no PR when the entry was written. It was pushed at `01369bc` and opened as #10 on Alon's yes, and squash-merged into `main` on a second yes, the same day.
- The tests were not run. The change is docs only, and no file under `src/`, `test/` or `vm/` reads these docs (searched by name).
- The fixture was not read again. That its `main` is unprotected is the reading of the entry below.
- A confirmed EC is not a yes to an action. The two branches and the protection in `harness-fixture` (EC3, task 6.3), `eval validate` (EC11, task 6.4) and each tranche (EC10, tasks 6.7 and 6.8) still need Alon's yes when they are reached.
- `CLAUDE.md`, under "Commands", still asks for Alon's yes for a `node src/run.ts` run against the real `sbx`. The Phase 6 guard rail is the rule for an eval tranche: one yes that names its count and its cap (EC10). The first line was left as it is. If the two should be one rule, that is Alon's wording to choose.
- U3, U4 and U6 of Roadmap 9.4 are as open as they were: no sandbox was started.

Left for 6.1: `--result-tag` in `src/run.ts`. Clone the base branch alone (`--single-branch --no-tags`) and push the task branch to `refs/tags/eval-<run id>`, not forced (SoT ED3, EI4). Settle U4 first, with git alone and no sandbox: whether that clone leaves the `refs/remotes/origin/HEAD` that `src/run.ts:349` reads. If it does not, `git ls-remote --symref <url> HEAD` gives the default branch (Roadmap 9.4). A run without the flag stays as it is today: the tests of `test/run.test.ts` pass untouched (Roadmap 15). Tests run against `test/fake-sbx.mjs`, with no real run. The branch is `feature/phase-6-eval`, cut from `main` once this branch is merged.

### 2026-12-10 — Phase 6 designed: a build-loop eval. Proposed, not approved

This session wrote docs only, on `feature/phase-6-design`, cut from `main` at `2052869`. It wrote no code, made no real run and pushed nothing. Nothing changed in claude-skills, and audit section 7 is as it was.

| File | What changed |
|---|---|
| `SOURCE_OF_TRUTH.md` | The Phase 5 text is now Part A, unchanged below its title. Part B is new: sections 6 to 10, with the scope, the model (task, arm, wave, gate, checks K1 to K9, claims W1 to W7), invariants EI1 to EI8, decisions ED1 to ED12, and fourteen questions for Alon, EC1 to EC14. |
| `ARCHITECTURE_ROADMAP.md` | The same split. Part B, sections 8 to 16: what was measured, read, inferred and not known; the data; the components and their failure paths; the first waves; the run budget; steps 6.0 to 6.9; the exit check. |
| `TODO_WORKFLOW.md` | A Phase 6 table, 6.D and 6.0 to 6.9, and three rows under "Not scheduled". |
| `CLAUDE.md` | The reference lines name both parts. Six Phase 6 guard rails, marked proposed. |

Reading the ledgers also answered an older question. The two runs of this morning differ because the sandbox has no `npm` (`src/run.ts:65` installs `nodejs-24` alone) and both were started with no `--setup`. In run `20261210T084054750Z-15740` the builder said so and reported tests and lint as failed. The correctness lens blocked on it, and a fix round with no commit followed: four more stages, $1.01. The other three harness runs reported both as passing with no deviation. The ledger cannot say whether a stage installed `npm` or reported on a command that never ran, because a harness stage row keeps no tool calls. Roadmap 9.1 has the figures.

Checked this day, at harness `2052869` and claude-skills `88f7761`:

| What | Result |
|---|---|
| Both repos against `origin/main`, after `git fetch --all --prune` | on `main`, clean, 0 behind and 0 ahead; no open PR or issue in either |
| `node ../claude-skills/scripts/ledger.mjs report --json` on the four finished ledgers | $3.4381, $3.4748, $3.6719, $3.8665; 10, 10, 10 and 14 stages; 0, 0, 0 and 1 fix rounds |
| The stage rows of both 2026-12-10 runs | Roadmap 9.1, M3 to M6, M8 and M9 |
| How the two runs were started | the command line in that session's transcript: no `--setup` |
| `node src/run.ts --help` | the `--config` line reads as the design quotes it |
| The fixture, by `git ls-remote` and the GitHub API | `main` at `0b89a32`, not protected; `feature/slug` at `1ec8091`; the five tags of Roadmap 9.1, M10 |
| The five outside sources | fetched, and the parts named in Roadmap 9.5 read. No paper was read whole. |

Not done, or not verified:

- The design is not approved. EC1 to EC14 are open, and the docs assume the recommended answer to each.
- The branch is not pushed and has no PR.
- No sandbox was started, so three things the design leans on were not tried: the command that puts `npm` on PATH (U3), whether a `--single-branch --no-tags` clone leaves `refs/remotes/origin/HEAD` (U4), and whether the two golden tags pass checkers that are not written yet (U6).
- The command lines of the runs of 2026-12-08 and 2026-12-09 were not looked up. That they ran without `npm` is an inference (Roadmap 9.3, F1).
- The cache's lifetime was not looked up. That the fourth run was cheaper because of it is an inference (F3).
- Every cost in Roadmap 13 except T3's per-run mean is an estimate. The harness has never built row 1.3.
- The audit's phase plan still ends at row 5, and the README has no Phase 6 row. Both wait for approval.

Left for 6.0: on approval, add the dated note under the table in audit section 6 with the row-6 wording of Roadmap 16, add the README row, and take "proposed, not approved" off the headers of both Part B's, the TODO section and the `CLAUDE.md` guard rails. If Alon answers an EC differently from its recommendation, change the SoT first, then the roadmap, then the TODO.

### 2026-12-10 — The sixteen fix commits reviewed; two findings fixed

The review the entry below lists as not done: `3df470d..c3a757c`, 7 reviewers and 4 verifiers, all reading only. Each of the sixteen commits does what its row says. No blocker. Ten findings, F1 to F10; Alon chose F1 and F2. Both went to `main` through #5, squash-merged on Alon's yes. The commits named below are on `feature/phase-5-review-fixes`, which is kept, on origin too.

| # | Finding | Commit of the range | State |
|---|---|---|---|
| F1 | part B of the exit check compared a page with the report's outcome as written, so it failed on a run-end row that says `live`, which the roster reads as `?` since `5d8de81` (`test/roster-exit-check.mjs`) | `5d8de81` | fixed in `4d770ef`: the check expects `?` for an outcome of `live`, or an empty one |
| F2 | of the four arms part B has for a run with no run-end row, only the silent one had a test | `59166ec` | `66d61e0`: the same test holds a run heard from within its bound, expected live. The arm for a bound that runs out during the pass has no test. |
| F3 | a folder at a page's temporary name is not removed, so that page fails on every pass of that process; the comment in `writePage` says the name is removed. The stuck page is older than the commit. | `3392128` | fixed in `ff31630`: after a failed write, whatever holds the temporary name is removed, a folder with what is in it too. A link inside the folder is removed as a name, and what it leads to is not entered. A test plants a folder that holds a file and a link to a folder outside `--out`. |
| F4 | a temporary file left by an earlier process with the same pid makes the first write fail once; before `wx` it was overwritten | `3392128` | fixed in `cfc1ea5`: a plain file with one name at the temporary name is removed and the write is made once more, with `wx` again. A hard link, a symbolic link and a folder are refused as before. |
| F5 | the test of the exit check pins "for 120 min"; it reads 121 if 60 s pass before part B | `59166ec` | fixed in `3c31f4a`: the test reads the minutes from the line and holds them between the count at the check's start and the count at its end |
| F6 | Roadmap 7, part B, does not say that a run whose pid exists is held to its silence bound | `59166ec` | fixed in `b5f4176`: the row says it, and that the check expects `?` for an outcome of `live`, or an empty one |
| F7 | part B reads the ledger and the log's time after the pass, so a live run in `--runs` that changes in between fails the check | `59166ec` | fixed in `eca0892`: part B reads each run before the pass and again after its last read of it. A run that differs is held to its row on the index, and its state and figures are not compared; Roadmap 7 says so. A test writes a run's log between the pass and that read. Part D still fails when a file in `--runs` is written while the script runs, and a ledger that appears during the pass still fails the count of rows. |
| F8 | SoT 2.2 and Roadmap 4.4: "any other string" and the `?` row both match an outcome of `live` | `5d8de81` | fixed in `5cb9cf8`: the first row excludes `live` and an empty outcome in both files |
| F9 | the stop test of `watchLoop` has no timeout, so a loop that never stops would hang it; "leaves no timer behind" asserts nothing for SIGTERM | `9084dbd` | fixed in `c60ecd8`: the interval runs on a mocked clock, each wait for the loop gives up after 5 s, and after SIGTERM the test moves the clock and counts no further pass |
| F10 | the `--watch` test waits for its child's exit with no timeout | `05a256c` | fixed in `0399904`: the wait gives up after 10 s, fails the test and lets go of the child |

Checked this day, on Node v24.11.0 at claude-skills `88f7761`:

| What | Result |
|---|---|
| `node --test "test/*.test.ts"` on `main` at `c8858ba` | 78 tests: 77 passed, 1 skipped, 0 failed, 67 s |
| `node test/roster-exit-check.mjs --plugin ../claude-skills` on `main` | exit 0, 35 lines, every one `ok` |
| The R6 test with the line it covers broken (`src/roster.ts`, the re-read of a run that was live; then `wasLive` kept for any run not done) | fails both times |
| The R8 test with either reset of the `mkdir` branch removed | fails both times |
| The test of the exit check with F1's comparison put back, and with the live arm broken two ways | fails each time |
| Both commands on the branch at `66d61e0` | the same counts: 78, 77, 1, 0; exit 0 and 35 lines |

Not done, or not verified:

- F3 to F10 were not done in this session. They were fixed later the same day: F6 and F8 through #6, F5, F7, F9 and F10 through #7, F3 and F4 through #8.
- No finding was reproduced by running: each rests on the code as read. The exception is F1 and F2, whose tests were seen to fail.
- Whether `wx` refuses a symbolic link on Windows whose target does not exist. Node's documentation promises it on POSIX only. It takes an account that may make symbolic links to try.
- A run-end row with no `outcome` at all: the report calls it `unfinished`, part B then expects `unfinished`, and the roster draws `?`. It was so before `3df470d`, and F1 does not touch it.
- No `--demo`, no real run, and the Linux-only test has still never run.

### 2026-12-10 — Phase 5 exit: the review fixes, the merge, the demo and a watched run (task 5.8)

Shipped: tasks 5.D and 5.0 to 5.7 are on `main` as `d4d4cfc` (#3, squash-merged on Alon's yes). Task 5.8 is done and reads `[FINISHED - PENDING MERGE]` on `feature/phase-5-exit`, a branch that holds docs only. `feature/phase-5-interface` is kept, on origin too, and its commits are the ones named below.

Alon's answers this day:

| Asked | Answer |
|---|---|
| The twelve choices in the 2026-12-09 entry below | yes to all twelve |
| The findings of the review of `741df24..3df470d` (2026-12-09, 7 reviewers, 7 verifiers, no blocker) | fix R1 to R8, S1 to S4, N1 and N8; leave the other nits |
| R5's rule: a run-end row whose outcome is `live`, or empty, reads `?` | confirmed. SoT 2.2, Roadmap 4.4. |
| Push `feature/phase-5-interface` and open #3; squash-merge it | yes to each |

What was fixed, one commit per finding:

| # | Finding | What was done | Commit |
|---|---|---|---|
| R1 | `prev/` (8 files) and `last-test.txt` were stray files nothing referenced | removed | `ced6d3a` |
| 5.D | the TODO row still read `[IN PROGRESS]` | set to finished, pending merge | `c37f6c5` |
| R5 | a run-end row's outcome was free text, so an outcome of `live` gave an ended run's page the reload script and a rewrite on every pass | such an outcome reads `?`. Proposed in the SoT first, then confirmed. | `5d8de81`, `c3a757c` |
| N1 | a page's temporary file was opened with default flags, so a link planted at its name was written through | opened with `wx`. The planted name is removed by the cleanup that was already there, and the next pass writes the page. | `3392128` |
| R6 | no test for a live run that goes silent on unchanged files | a test. The code needed no change. | `171a709` |
| R7 | no test for the watch loop in `main` | `ticker` and `watchLoop` are exported and `main` calls both; two tests | `9084dbd` |
| R8 | no test reached the `mkdir` failure inside a pass | a test, with a second part that makes the two resets in that branch matter. The code needed no change. | `352cdf1` |
| N8 | the `--watch` test did not wait for its watcher to exit before the temp folder was removed | it waits, and the removal retries | `05a256c` |
| R4 | part B of the exit check took a run for live whenever its pid existed | it applies the silence bound of SoT I4, as the roster does. A test runs the whole check over a folder with such a run. | `59166ec` |
| R2 | part A read `index.html` once, though a pass writes the index after the pages | it waits for the index row as it waits for the page | `7575542` |
| R3 | part A killed the watcher as soon as the run's page said done | it waits for the index to show the run done with no script, counts that as a check, then kills. The check prints 29 lines where it printed 28. | `bc828d2` |
| S1 | Roadmap 2.4 and 3.3 did not say that a page is rewritten when a neighbour changed, or the index when a ledger is gone | both added | `4382a59` |
| S2 | the README and Roadmap 4.6 named fewer controls than the script holds on | both say a link, a button or a "Full result" summary | `388e79d` |
| S3 | Roadmap 4.2 did not say which time "Paused at" shows | it says the time the page was generated | `8762606` |
| S4 | the README and Roadmap 7 said the demo's stages take "a few seconds" | 4 to 26 seconds. The exit check's own header said the same and was reworded too. | `ea43752` |

Checked this day, on Node v24.11.0 at claude-skills `88f7761`:

| What | Result |
|---|---|
| `node --test "test/*.test.ts"` on `main` at `d4d4cfc` | 78 tests: 77 passed, 1 skipped (the one that needs Linux or macOS), 0 failed, 58 s. The same counts on the branch at `ea43752`. The Phase 4 test that depends on the PC's speed did not fail in any of the three full runs of the day. |
| `test/roster.test.ts` | 49 tests, up from 42 |
| `node test/roster-exit-check.mjs --plugin ../claude-skills` on `main` at `d4d4cfc` | exit 0, 29 lines, every one `ok`. In part A the page was generated 1981, 1943 and 1954 ms after the row it shows. |
| The same command after the two real runs below, with five ledgers in `runs/` | exit 0, 35 lines, every one `ok`. For both new runs the seats, the cost and the time on the pages equal `ledger.mjs report --json`. |
| `node test/roster-exit-check.mjs --plugin ../claude-skills --demo` on `main` | Alon ran it and answered yes to each of its six items |
| One real run watched on the roster | Alon watched run `20261210T084054750Z-15740` live and found nothing wrong: fixture row 1.2 from `main` at `d4d4cfc`, cap $8 and 20 min, done, $3.87 reported over 14 stages, 4.4 min, one fix round, `feature/slug` pushed at `1ec8091`. Its page has 11 seats; three lenses hold two appearances each. |

The real run was started twice. The first, `20261210T083048822Z-14416` (done, $3.67 over 10 stages, 5.7 min, `feature/slug` pushed at `ee42966`), ran under the watcher but Alon did not see it: it was started before he had the page open. Its page was read from the file while it ran and after it ended, and it followed the ledger both times. It is not the watched run.

Done outside this repo, each on Alon's yes:

| What | Detail |
|---|---|
| Tags on `harness-fixture` | `harness-run-1.2-20261209` at `be72520` and `harness-run-1.2-20261210` at `ee42966`, so that the result of each earlier run stays reachable |
| `feature/slug` on `harness-fixture` | force-reset to `0b89a32` before each of the two runs. It is at `1ec8091` now, so another run of row 1.2 needs the reset again. |
| The `sbx` daemon (v0.55.0) | it would not start: the same `containerd.sock.ttrpc` error as on 2026-12-09. Its `containerd` folder was renamed to `containerd.stale-20261210`, beside the `containerd.stale` of 2026-12-08, and the daemon started. No `sbx reset`. |

Nits of the same review, left on purpose. None is fixed:

| # | Nit |
|---|---|
| N2 | a ledger read that fails inside `readLedger` is cached as a blank unfinished run (`src/roster.ts`, `readSource`) |
| N3 | a page left behind while live keeps reloading, with a false stale notice |
| N4 | a stage result has no size cap on the page |
| N5 | the exit check prints `-Infinity` when no delay was measured |
| N6 | the exit check fails part D if anything writes into `runs/` while it runs: never run it beside a real run or a freshly started watcher |
| N7 | Ctrl+C on the scripted exit check leaves a `roster-exit-*` temp folder, and each `--demo` leaves one `harness-run-*` folder |
| N9 | a named pipe called `x.jsonl` blocks the watcher on Linux and macOS |
| N10 | `onePass` has only test callers; `STAGE_LIMIT_MIN`, `SILENCE_SLACK_MIN` and `CSP_LIVE` are exported with no importer |
| N11 | the newest-first index is inverted by hand in two places in `src/roster.ts`, and `neighborsOf` lives in the page module |
| N12 | the reload script rewrites the class and the title every 250 ms |

Not done, or not verified:

- The sixteen fix commits, `ced6d3a` to `c3a757c`, were not reviewed by anyone.
- R2, R3 and N8 have no failing test: each is a matter of timing, and their commits say so.
- The stop test of R7 gives the loop its signals from an emitter. A real Ctrl+C was not sent: on Windows a signal sent to a child ends it before its handlers run.
- A closed stage row whose outcome is `live` would still draw its seat as live (`src/roster-view.ts`, `appearanceOf`). It was seen while fixing R5 and left alone: it changes neither the run's state nor whether the page carries the script.
- A screen reader pass, and the light theme. Which browser Alon watched in was not recorded.
- The Linux-only test has still never run.
- Two lines of the design docs are out of date and were left as they are: SoT section 3 says of the invariants that "none is built yet", and the Roadmap's opening says "nothing here exists yet".

Left for whoever comes next: nothing is scheduled. The audit's phase plan ends at row 5, and the TODO's "Not scheduled" table lists what waits for a decision.

### 2026-12-09 — Watching a run: `--watch`, the exit check, the README (tasks 5.5 to 5.7)

Shipped: nothing merged, nothing pushed. Tasks 5.5, 5.6 and 5.7 are on `feature/phase-5-interface` and read `[FINISHED - PENDING MERGE]`. Task 5.8 was not started.

| Task | What exists now | Commits |
|---|---|---|
| 5.5 | `node src/roster.ts --plugin ../claude-skills --watch`: a pass every 2 s that reads only the runs that are new, changed or live, and writes only their pages, the pages whose links changed, and the index. A live page carries the one script, allowed by its hash in the CSP: it reloads every 2 s, has Pause, holds while the reader is busy, and says when the watcher has stopped. The last page of a run has no script. | `b0089e5`, `24fb333`, `53689d5`, `7836d7b` |
| 5.6 | `test/roster-exit-check.mjs`: parts A, B and D scripted, part C behind `--demo` | `c799bcc` |
| 5.7 | README "Watching a run", the roster exit check under Tests, row 5 of the phase table, three lines under Limits; `npm run roster` | `f7e0656` |

Checked this day, on Node v24.11.0 at claude-skills `88f7761`:

| What | Result |
|---|---|
| `node --test "test/*.test.ts"` after 5.7 | 71 tests: 70 passed, 1 skipped (the one that needs Linux or macOS), 0 failed, 54 s. The same after 5.5 and after 5.6. The Phase 4 test that depends on the PC's speed did not fail in any of the three runs. |
| `test/roster.test.ts` | 42 tests, up from 34 |
| `node test/roster-exit-check.mjs --plugin ../claude-skills` | exit 0, 28 lines, every one `ok`. In part A the page was generated 1961, 1982 and 1975 ms after the row it shows. |
| A pass over 100 ledgers | first pass 164 ms, an idle pass 7.6 ms, a pass with one live run 16.6 ms. Roadmap section 6 has the detail. No target is set. |
| Real pages in a browser | Roadmap 4.8. Two things were fixed from it, both in `53689d5`: Tab from one held control to the next reloaded the page, and the status line could cover a focused "Full result". |

Not done, or not verified:

- A screen reader pass. The session had no screen reader. Roadmap 4.8 says what such a pass has to settle, and it is listed under "Not scheduled" in the TODO.
- `--demo` has not been run. It is Alon's to watch. The harness launch it uses was run once outside `--demo`, against `test/fake-sbx.mjs` with every sleep a hundredth as long: exit 0, ten stages `ok`.
- The light theme was not looked at. Neither was any browser other than the Chromium in the Claude desktop app.
- Row 5.D of the TODO still reads `[IN PROGRESS]`, though its own text says the docs were approved on 2026-12-09. It was left as it was.

Choices made where the docs leave room. Each is Alon's to change:

| # | Choice | Where |
|---|---|---|
| 1 | The stale notice is an alert once. The script puts `#stale` in the address so the next reload does not announce it again. | `src/roster-page.ts` `RELOAD_SCRIPT`, Roadmap 4.6 |
| 2 | A page that is paused, held or due to reload is not judged stale. | same |
| 3 | Only the script's timer reloads; an event only redraws the status line. A pointer that is down keeps the page for up to one interval. | same |
| 4 | With keyboard focus on the button the page holds, and the button still reads Pause. When the page holds for another reason, the button reads Resume. | same |
| 5 | The status line is hidden until the script shows it, so a page without JavaScript shows no dead button. It stays at the top while the page scrolls, and sits in the flow in a window under 480 px high. | `statusLine`, the page's CSS |
| 6 | The index carries the script only while a run is live (Roadmap 2.4), so an index opened with no run live does not notice a new one. | `indexPage`; Roadmap 4.8, V7 |
| 7 | A ledger deleted from `runs/` loses its row on the index. Its page file stays in `--out`: the roster deletes nothing. | `src/roster.ts` `watcher` |
| 8 | `--watch` prints a failed write once, and again only when what failed changes. | `src/roster.ts` `main` |
| 9 | The exit check times the watcher's share of a page's delay and allows one interval plus 500 ms. The reload's share is the script's own interval and is not timed. | `test/roster-exit-check.mjs`, Roadmap section 6 |
| 10 | Part B of the exit check writes its pages to a temp folder, not to `runs/roster`, so part D can show that nothing in `runs/` changed. | same |
| 11 | The exit check calls a time equal when the page and the report are under a second apart: 185655 ms in the report reads `3:05` on the page. | same |
| 12 | `--demo` does part C alone and does not run the scripted parts first. | same |

Left for 5.8: the three commands of Roadmap section 7 on merged `main`. The third is `node test/roster-exit-check.mjs --plugin ../claude-skills --demo`, which nobody has run yet. Then one real run watched on the roster.

### 2026-12-09 — Review findings on tasks 5.0 to 5.4 fixed

Shipped: nothing merged, nothing pushed. `/review-swarm` read `a9e8f5f..741df24` the same day and found no blocker. Its four spec questions went to Alon, and its seven should-fix findings and the nits were fixed, one commit per finding on `feature/phase-5-interface`. `test/roster.test.ts` went from 21 tests to 34.

Alon's answers, each with the doc line it changed:

| # | Question | Answer | Doc line changed | Commit |
|---|---|---|---|---|
| S1 | The index total came from `summarize()`, which adds session rows only, so a live or a killed run counted for $0.00. | The total is the sum of the Cost column: `summarize()` over the runs that ended, plus what the finished stages reported in a run with no run-end row. | Roadmap 4.1, 2.3 | `da96548` |
| S2 | A live run showed its cost with no `≥` while a stage was running. | `≥ $0.74` and "1 stage still running" while a stage runs; plain between stages. This replaces choice 2 of the entry below. | SoT 2.2 (a `usd` row of its own), Roadmap 4.1 | `7bbea65` |
| S3 | A ledger with stage rows and no run row got seats; Roadmap 3.5 said zero. | The seats stay. Zero seats would say no agent ran. | Roadmap 3.5 | `c3928ae` |
| S4 | The flat 65 min silence bound drew a run as unfinished when one stage ran longer under `--max-minutes`. | The bound is the longest one stage of that run may stay silent plus 5 min: 65 with no `--max-minutes`, `maxMinutes + 5` with one. | SoT I4, Roadmap 3.5 | `64f002e` |

Should-fix findings:

| # | What was wrong | Now | Commit |
|---|---|---|---|
| F1 | "Live now" was an empty link for a run with no page. | The run is named as text. | `62d7446` |
| F2 | A page that failed to draw did not fail the pass, was linked from its neighbour and was counted twice on the index. | The pass reports it (a single pass exits 1), the view is built again without it, and the index lists it once as "not drawn". | `8688c74` |
| F3 | `--out` pointing at a file ended in a stack trace after the address was printed. | One line and exit 2, before any address. | `626eea6` |
| F4 | Ledger text starting with `✓`, `●`, `?` or `×` and a space was painted as a state row. | Such a start is taken off any line that comes from a ledger. | `928f2c3` |
| F5 | A missing token count became 0; sums of turns and tokens, and the cap share of a `≥` cost, had no mark. | A missing count is `—`; a sum or a share that misses a stage reads `≥`. | `04e77fd` |
| F6 | No test reached the failed write, exit 1, the open check or the two helper fallbacks. | Three tests do. A folder whose name ends in `.jsonl` is now turned down on Linux and macOS too. | `fc118cc` |
| F7 | The hostile-text test never drew the index. | It does. The index had no hole: the test passed as soon as it was written. | `40169ae` |

Nits taken: a ledger named `index` gets no page; a page's temporary file is written inside the `try`; only the last 64 KB of a log is read; `Plugin.dir`, `AppearanceView.phase` and `AppearanceView.startedAt` are gone (Roadmap 2.3 follows); the two copies of the "reported no cost" sentence are one function, `gapsText`; the tests no longer expect a stage to take exactly `0:00`.

Nits left, on purpose:

| Nit | Why it was left |
|---|---|
| `usageText` from `journal.ts` in place of the two inline lists | It would be a ninth function loaded from the plugin, and "eight" is written into SoT D10, Roadmap 3.1, task 5.1 and the loader's check. The two lists became one local helper, `capsText`, instead. |
| `Pass.written` | Task 5.5's tests read it to check which pages a pass wrote. |

Seen while fixing: a killed run whose only stage was lost used to print "cost — is a lower bound"; it now reads "no cost reported yet: 1 stage reported no cost".

### 2026-12-09 — Roster built up to the index, single pass (tasks 5.0 to 5.4)

Shipped: nothing merged, nothing pushed. `feature/phase-5-interface` has one commit per task. `src/plugin-cards.ts` loads the cards from `--plugin`, `src/roster-view.ts` folds ledgers into the view model, `src/roster-page.ts` draws the run page and the index, and `src/roster.ts` is the command. `node src/roster.ts --plugin ../claude-skills` writes `runs/roster/index.html` and a page per run, then prints the index's `file://` address. `test/roster.test.ts` has 21 tests; all pass.

Checked this day on the three ledgers in `runs/`: one pass wrote the index and three run pages, and the hashes of every `.jsonl` and `.log` were the same before and after. The pages were opened in the desktop app's browser. Its tools cannot read a `file://` page, so they were served for that look by a throwaway local file server kept outside the repo; the roster itself still has no server. Run `20261209T113820416Z-18028` showed ten seats, all done, `$3.47 of $8.00 · 43%` and `3:05 of 20 min · 15%`.

One Phase 4 test depends on how fast the PC is: `test/run.test.ts`, "--max-minutes: the stage that ran out of time is stopped and the run ends as a time cap". It failed twice at `559e660`, before any Phase 5 code, and after each of 5.0 to 5.3, in suite runs that took 206 to 332 seconds. It passed in the run after 5.4, which took 73 seconds (50 tests: 49 passed, 1 skipped). The log a failing run prints shows why: with `--max-minutes 0.05` the run has 3 seconds, the fake sandbox's setup took longer than that, and the cap was reached before `plan` started. The test was left alone (Phase 4 code).

Choices made where the docs leave room. Each is Alon's to change:

| # | Choice | Where |
|---|---|---|
| 1 | For the silence bound (I4), the age of the log is the log file's modification time. No log line is parsed, as D8 asks. | `src/roster.ts` `readSource`, `src/roster-view.ts` `foldRun` |
| 2 | A run with no run-end row shows the cost its finished stages reported, and its turns are summed from stage rows until a session row exists. | `foldRun` |
| 3 | A cap that was not set reads `$3.47 · no cap`. With `no cap` alone the run's cost would appear nowhere on its page. | `src/roster-page.ts` `capsView` |
| 4 | `loadPlugin` throws a `PluginError`; `src/roster.ts` turns it into exit 2. | `src/plugin-cards.ts` |
| 5 | `src/roster.ts` turns down an argument it does not know (exit 2). `--watch` is one of those until 5.5. | `main` |
| 6 | SoT I6 says "the plugin's two files". Three are imported (`ledger.mjs`, `cards.ts`, `journal.ts`), as D10, Roadmap 3.1 and task 5.1 say. The SoT line was not edited. | `src/plugin-cards.ts` |
| 7 | `--out` is created with its parents, so a missing runs folder is created along with `runs/roster`. | `onePass` |

Left for 5.5: `--watch` and the pass loop of Roadmap 3.3 (today every page is rewritten on each pass). The reload script, and its hash in the CSP: today the CSP allows no script at all. The status line. When a new run appears, the page of the run before it needs one more write so that its "Newer run" link exists. The checks on real pages that the UX review could not do. Seen while rendering: the cards are one column in an 800 px pane and three at 1440 px.
Left for 5.6: `test/roster.test.ts` already has a `hashes` helper that does part D's before-and-after check on a temp folder.
Left for 5.7: the `roster` script in `package.json` and the README section.

### 2026-12-09 — Phase 5 design docs written (task 5.D)

Shipped: nothing merged. `SOURCE_OF_TRUTH.md`, `ARCHITECTURE_ROADMAP.md`, `TODO_WORKFLOW.md`, `CLAUDE.md` and this file exist on `feature/phase-5-interface`. Alon approved them as written the same day, with the default answer to each of C1 to C9 (SoT section 5). No code was written.

Decided by Alon this day: Phase 5 lives in harness; the host is a local browser page; the live source is the ledger tail, and OTel stays the batch export.

Checked this day, on Node v24.11.0 at claude-skills `88f7761`: Node cannot import `mods/workflow-watch/hooks/cards.ts` as it stands (`ERR_MODULE_NOT_FOUND` on `./journal`); with a `module.registerHooks` resolve hook that retries a relative specifier with `.ts`, it loads, and `linesPanel` and `usagePanel` draw harness-shaped data. `journal.ts` loads with no hook. The probe was a scratch file and is not in the repo.

Left for 5.0: the audit's row 5 and the README still describe a live OTel stream and say workflow-watch cannot show harness runs; both need the dated notes.
Left for 5.1: turn the probe into `src/plugin-cards.ts`. The hook must only retry relative specifiers that have no extension, and only after the normal resolve failed.
