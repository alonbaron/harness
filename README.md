<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-light.svg">
    <img alt="harness architecture: the host CLI drives the alon-skills build loop inside one Docker Sandboxes microVM per run, with one claude -p process per stage. Results go into a run ledger, the work leaves by git push, and a held-out eval scores it in a separate sandbox." src="./assets/architecture.svg" width="900">
  </picture>
</p>

# harness

harness runs an unattended coding-agent build loop inside a disposable microVM. You point it at a git repo with a table of tasks. It clones the repo in a fresh [Docker Sandboxes](https://docs.docker.com/sandboxes/) (`sbx`) sandbox, builds a task there as a series of unmodified `claude -p` processes, and pushes a feature branch. Cost and time caps cover the whole run, and every stage is recorded in a ledger on your machine.

It is one half of a pair:

| | What it is |
|---|---|
| [alon-skills](https://github.com/alonbaron/claude-skills) (the `claude-skills` repo) | the Claude Code plugin: the skills, the guard hook, the ledger and the build loop itself (`workflows/build-loop.js`) |
| harness (this repo) | the runtime around it: the sandbox, the caps, the push, the usage gate, the watchdog and the eval |

harness loads the loop script from your alon-skills checkout and runs it unchanged. The prompts, the stages and the review rounds are the plugin's.

**Contents:** [Quickstart](#quickstart) · [Commands and flags](#commands-and-flags) · [What one run does](#what-one-run-does) · [Caps and safety](#caps-and-safety-boundaries) · [Ledger and traces](#run-ledger-and-observability) · [Eval](#the-eval) · [Tests](#tests) · [Status](#status-and-design-docs)

## Quickstart

### What you need

- Node 24 or newer. There is no build step and nothing to `npm install`: Node runs the `.ts` files as they are.
- Docker Sandboxes (`sbx`), signed in to Claude.
- A GitHub secret in `sbx` (`sbx secret set github`) that can push to the repo you want built. A fine-grained token limited to that one repo keeps a stage away from your others.
- Claude Code signed in on this machine, for the [usage gate](#the-usage-gate-and-the-watchdog). The gate reads Claude Code's login from `~/.claude/.credentials.json`. Without it the gate reports `unknown` and the run starts anyway.
- `git config user.name` and `user.email` set. The stages commit under that identity.
- A checkout of [alon-skills](https://github.com/alonbaron/claude-skills).
- A target repo the build loop can read: a `TODO_WORKFLOW.md` table of rows, a `SOURCE_OF_TRUTH.md` and a `## Commands` table in `CLAUDE.md`. The [alon-skills README](https://github.com/alonbaron/claude-skills#readme) lists what it needs, and the plugin's `architect` skill has templates for all of it.

`sbx` itself was verified on Windows 11 with v0.55.0. CI runs the tests on Linux, against a stand-in for `sbx`.

### Install

```
git clone https://github.com/alonbaron/harness.git
git clone https://github.com/alonbaron/claude-skills.git
cd harness
```

### Run

A run spends your Claude usage and pushes to the repo. Turn on branch protection for its default branch first ([why](#limits)).

```
node src/run.ts --repo https://github.com/<owner>/<repo>.git --branch <branch> --task <id> \
  --plugin ../claude-skills --max-cost 10 --max-minutes 40
```

## Commands and flags

### `node src/run.ts`

`--repo` and `--plugin` are required. `node src/run.ts --help` has the full text.

| Flag | What it does |
|---|---|
| `--repo <url>` | the repo to build, as the sandbox will clone it (https) |
| `--plugin <path>` | the alon-skills checkout on this machine |
| `--branch <name>` | the branch to clone (default: the remote's default branch). A feature branch an earlier run pushed resumes that row. |
| `--task <id>` | build that TODO row only |
| `--tasks <n>` | up to n rows in this run (default 1) |
| `--profile <auto\|engine\|mechanical\|docs\|fix>` | the loop's profile for every row; beats a `profile` in `--config`. With neither, the loop's default, `auto`, classifies each row. |
| `--parallel-lenses` | run the review lenses side by side and split the remaining budget between them. Without it one `claude` process runs at a time. |
| `--config <file>` | JSON merged into the loop's options (`models`, `efforts`, `rowProfiles`, `maxFixRounds`, `skipLenses`, `scratch`) |
| `--setup <command>` | a shell command run in the cloned repo before the first stage, for the toolchain your repo needs (repeatable) |
| `--max-cost <usd>` | stop once the cost claude reported for the run's stages reaches this |
| `--max-minutes <min>` | stop once the run has taken this long |
| `--verify <command>` | a command the harness runs itself at fixed points, recording the exit code (repeatable); see [the gate](#the-gate) |
| `--verify-gate` | with `--verify`: push nothing when the last gate is not ok |
| `--result-tag` | clone `--branch` alone and push the result to the tag `eval-<run id>` instead of a branch |
| `--no-gate` | start without the usage gate and without reading the usage window |
| `--runs <dir>` | where the ledger and the log go (default: `runs/`) |

| Exit | Meaning |
|---|---|
| 0 | the loop ran to its own end. A row can still have closed as `[BLOCKED]`; read the `loop ended:` line. |
| 1 | a stage process ended without a result document, a stage ran past its own 60-minute limit, a close stage failed, a usage limit was hit, or `--verify-gate` found the last gate not ok |
| 2 | bad arguments, or setup, a copy or the push failed |
| 3 | the usage gate said wait; nothing was started |
| 4 | a cap ended the run |
| 130 | interrupted (Ctrl-C) |

### Other commands

| Command | What it does |
|---|---|
| `node src/watch.ts [--max-restarts 3] [--dry-run] -- <run.ts arguments>` | runs `run.ts` and resumes it after a usage limit or a cap |
| `node src/usage.ts <probe\|gate\|log\|stats>` | reads the usage window, asks the gate, or prints the session log |
| `node src/eval.ts <validate\|score>` | proves the eval's checkers, or scores a finished run; see [the eval](#the-eval) |

### The usage gate and the watchdog

Before a run starts, the gate reads your plan's 5-hour and 7-day usage windows. The run starts only if the 5-hour window plus an estimate for its rows stays within 100%, and the 7-day window is below `HARNESS_WEEKLY_MAX` (default 98). The reading comes from an endpoint Anthropic does not document, so it can stop working; the gate then says `unknown`, which is logged and does not block the run.

`src/watch.ts` waits for the window to reset and restarts a run that was cut short, from the branch it had pushed. Each restart gets the run's caps afresh. Estimates, exit codes and restart rules are in [docs/task-profiles.md](docs/task-profiles.md).

## What one run does

| Step | Where | What happens | Stops the run if |
|---|---|---|---|
| 1 | host | `sbx create --skills off claude`, launched from a new empty folder, no workspace path; then `sbx inspect` | create fails, or `sbx inspect` does not say `Workspace: -` and `Configured host mounts: none` (exit 2) |
| 2 | sandbox | installs node, which the stage runner and the plugin's guard hook need | install fails (exit 2) |
| 3 | host to sandbox | copies in the plugin's `.claude-plugin/`, `hooks/` and `scripts/`, and this repo's `vm/`. The same copy is made again before each later stage, over emptied folders; lenses that run side by side share one copy. | a copy fails, at setup or before a stage (exit 2) |
| 4 | sandbox | `git clone`, sets the owner's git identity, runs each `--setup` command in the repo. With `--result-tag` the clone is `--single-branch --no-tags`: the `--branch` alone, so no other branch and no earlier result comes in with it. | any of them fails (exit 2); with `--result-tag`, also when the remote names no default branch |
| 5 | host drives, sandbox runs | the plugin's `workflows/build-loop.js`, unchanged; each stage it asks for is one `claude -p` process | a cap is reached (exit 4), a usage limit is hit, or a stage process ends without a result document (exit 1). A stage that claude ran and that returned no result is the loop's to handle: it retries a read-only stage once and closes the row. A close stage that fails ends the run after the loop (exit 1), because the TODO row would not record what was built. With `--verify`, the harness runs your commands itself at three points on the way ([the gate](#the-gate)); without `--verify-gate`, a gate only records. |
| 6 | sandbox | `git push <the --repo url> refs/heads/<task branch>:refs/heads/<task branch>`; never main, master or the remote's default branch, never forced. With `--result-tag` the right side is `refs/tags/eval-<run id>` and no branch is pushed; git turns down a push to a tag that exists. | the push fails, or the branch name the sandbox reports is not one (exit 2). With `--verify-gate`, the gate after the loop is not ok: nothing is pushed, to a branch or to a tag (exit 1). |
| 7 | host | `sbx rm` | |

A run that ends any way other than step 7 makes no push at its end and stops its sandbox without removing it, so you can read the tree the stages left before `sbx rm`. What it pushed after earlier stages stays on the remote.

### Pushes along the way, and resuming

Without `--result-tag` or `--verify-gate`, the branch the loop has checked out is pushed after each stage that ended `ok`, with the same push as step 6. A push that fails here gets a log line and the run carries on. With either flag nothing is pushed before the end.

When a usage limit, a cap, a failure or Ctrl-C ends a run that has pushed a branch, its last log line names the branch and a `resume:` command: the same arguments with `--branch <that branch> --task <row>`. The new run clones that branch, and the loop picks up after the stages its `.build-loop/<row>.json` records as done.

### One stage

| | |
|---|---|
| Process | `claude -p --model <alias> --effort <level> --output-format json --json-schema <schema> --plugin-dir /home/agent/plugin --settings /home/agent/harness/stage-settings.json [--max-budget-usd <left>]` |
| Model, effort, schema, prompt | whatever the loop script gives that stage; the harness adds nothing to the prompt. It sets one default: engine-profile builds run on opus unless `models` in `--config` has a `build`. |
| Reads | the cloned repo, and the prompt on stdin |
| Writes | the cloned repo; its result is the `structured_output` of claude's JSON document |
| Guard | `ALON_SKILLS_GUARD=1` and `ALON_SKILLS_STAGE=<stage>`: the plugin's PreToolUse hook blocks commits on main, force-pushes, branch deletion, skipped git hooks, a write to `TODO_WORKFLOW.md` or `docs/handoff.md` outside the plan and close stages, and a run of the repo's whole test suite |
| Ledger | a `stage-start` and a `stage` row in `runs/<id>.jsonl` with the model, effort, tokens, turns and the cost that process reported |

### The verify stage

The harness has no list of stages: it runs whatever the loop script asks for. Since alon-skills 3.4.0 that includes a verify stage, just before the close, for a row that is otherwise finished and whose branch has `.claude/skills/verify/SKILL.md`. The loop skips it when only docs or tests changed, unless the row had a fix round or was resumed. It has nothing to do with `--verify` below: here a model follows the repo's skill, and its ledger row says what that model reported.

- When it fails, the row closes as `[BLOCKED] verify failed: ...` and the work is still pushed as in step 6. The run exits 0, because the loop reached its own end. To see that the row is blocked, read the `loop ended:` line or the ledger's session row.
- One exception: a mechanical row is verified again when the batch fix changes it, which is after its close. If that fails, the row goes back to `[IN PROGRESS]`.
- To try a blocked row again, run with `--branch <the branch> --task <row>`. The loop builds again with the recorded failures in the prompt.
- Whatever the skill needs (a browser, a database) has to be installed with `--setup`. A check that can't run counts as a failure.

### The gate

```
node src/run.ts … --verify "npm test" --verify "npm run lint" [--verify-gate]
```

The commands are yours, not a stage's. The harness runs them in the cloned repo and reads the exit codes itself, so the ledger holds something to set beside what the builder and the reviewers reported about tests and lint. No model runs, and no stage is told the outcome.

| | |
|---|---|
| When | after a build stage that returned ok, after each fix stage (also one that came back with no result), and after the loop ends, before the push |
| How | each command as `bash -lc <command>` in the repo, through `vm/run-stage.mjs`, which stops it and its process group after 5 minutes. The runner is copied in again first, and again before the next stage. |
| Ledger | one `stage` row per gate: label `gate:<task>:build`, `gate:<task>:fix<round>` or `gate:<task>:end`, phase `Gate`, no model, and a cost, turns and tokens of 0. A run whose planner picked no row and that was given no `--task` labels its one gate `gate:end`. The gate after a batch fix is `gate:batch-fix1`. |
| Result | `{ ok, moment, head, commands: [{ command, exit, timedOut, ms }], diff: { files, lines } }`. `ok` is true when every command exited 0. `diff` is `git diff --shortstat` from the commit the run cloned at. |
| Unknown is not zero | a command stopped at its limit reads `timedOut: true` and `exit` 124. One whose exit code could not be read reads `exit: null`: the code counts only when the command's wrapper named it on its last line and `sbx exec` ended with the same one. `head` or `diff` is null when git gave none. |
| `--verify-gate` | when the gate after the loop is not ok, the run pushes nothing and ends failed (exit 1), with its sandbox kept. Without the flag a gate only records. |

`ledger.mjs report` counts each gate row as a stage.

## Caps and safety boundaries

### Caps

Both caps are optional and cover the whole run. Set both for anything unattended.

| Cap | How it is held |
|---|---|
| `--max-cost` | Checked before each stage starts, and handed to claude as `--max-budget-usd` with whatever is left. claude checks it between model calls, so one call can overshoot. A stage stopped at its budget ends the run (exit 4) when under a cent of `--max-cost` is left. If the run has more, only that stage's share ran out: the stage returned nothing, and the loop handles it. |
| `--max-minutes` | Wall-clock time. `vm/run-stage.mjs` stops claude and its whole process group inside the sandbox, and the sandbox is stopped after it. Without the flag each stage gets 60 minutes; one that runs past them is stopped and the run fails (exit 1). |
| `sbx` calls | The host gives up on `sbx create` after 10 minutes and on an `sbx cp` after 2 (exit 2). |

### What crosses between the host and the sandbox

| Direction | What |
|---|---|
| in | the plugin's `.claude-plugin/`, `hooks/` and `scripts/`, the stage runner and stage settings, each stage's prompt and `claude` arguments, the `--repo` url, the `--branch` name, the `--setup` commands, the `--verify` commands, your git name and email |
| out | each stage's JSON result on stdout, which the orchestrator reads and the ledger keeps |
| out | for each `--verify` command: its exit code and the last line its wrapper printed, which names that code. Nothing else the command printed is kept. With them, the commit and the diff size git reports at each gate. |
| out | text for `runs/<id>.log` and the terminal: what the loop logs about a stage's answer (the task id, a stop reason), the commit hash and branch names git reports, the last lines a failed command printed (a `--setup` command, the clone, the push, the node install), the last lines of stderr from a stage process that ended without a result document, and the first 160 characters of what claude said when a usage limit was hit |
| out | commits, by `git push` to the repo's remote |

No host folder is mounted, and the orchestrator has no call that copies a file out of the sandbox ([`src/sandbox.ts`](src/sandbox.ts) is the whole list of calls). Text from the sandbox is written to the log as part of one line the harness starts, with line breaks and control characters replaced by spaces. It is still text a stage chose: read it as that.

### Limits

- **The guard hook is not a security boundary.** It stops a stage that ignores a rule, not one that sets out to get around it (see [`hooks/guard.mjs`](https://github.com/alonbaron/claude-skills/blob/main/hooks/guard.mjs) in alon-skills). A stage has root in its sandbox, so it can change the hook, the settings or the runner; copying them in again before each stage only keeps one stage's change from reaching the next.
- **Turn on branch protection** for the default branch of any repo you build here. The harness's own push names the url and both sides of the refspec, so the repo's push settings cannot send it to another branch. But a stage holds the same GitHub credential and can run `git push` itself, and branch protection is what keeps the default branch safe from that.
- **The gate runs where the stages ran.** A stage can change `npm`, the test runner or the tests themselves, so a gate says what your commands exit with on that ground. It does not say the row was built right. The [eval's scorer](#the-eval) is the check that runs where no stage ran.
- The research stage looks up library facts through the context7 MCP tools, which a sandbox does not have. It only runs when a spec lists unverified APIs.
- What `sbx exec` ends with when `sbx` itself fails is not on record. That is why a gate takes an exit code only with the wrapper's last line beside it, and writes `null` otherwise.

## Run ledger and observability

Each run writes three things under `runs/` (or `--runs`), which git ignores:

| File | What it holds |
|---|---|
| `runs/<id>.jsonl` | the ledger: one JSON row when a stage starts and one when it ends, plus rows for the run, its session and its end |
| `runs/<id>.log` | the same run as text |
| `runs/sessions.tsv` | one row per run: rows built, profile, cost, minutes, outcome, and the usage window before and after |

The ledger's reader and viewer are scripts in alon-skills:

```
node ../claude-skills/scripts/ledger.mjs report --dir runs
node ../claude-skills/scripts/tracker.mjs --ledger runs/<id>.jsonl
node ../claude-skills/scripts/ledger.mjs export --dir runs --out traces.json
```

- `report` summarizes stage outcomes, where runs stopped, and cost.
- `tracker.mjs --ledger` draws one run as an HTML page. Add `--watch` to follow a live run.
- `export` writes the runs as OpenTelemetry spans (OTLP/JSON). With `--endpoint <url>` it posts them to an OTLP/HTTP receiver instead. It is a batch export of finished stages, not a live stream.

<details>
<summary>Letting alon-skills' <code>/improve</code> read these ledgers</summary>

`/improve` looks for problems that repeat across rows. It reads a repo's ledgers only from `.claude/scratch/build-loop/runs` in that repo's checkout, so it doesn't see the ones here, though it can read their format. To let it, copy the ledgers of that repo's runs there:

```
mkdir -p <checkout>/.claude/scratch/build-loop/runs
cp runs/<id>.jsonl <checkout>/.claude/scratch/build-loop/runs/
```

Copy them rather than pointing `--runs` at that folder: the watchdog's lock and the usage history live in the `--runs` folder, and a second one would let two watchdogs spend the same window. A ledger holds text that sandbox stages wrote, so read what `/improve` proposes as you would read any stage's work.

</details>

## The eval

The eval asks whether a run built its row right, without taking a stage's word for it. A checker that no run is given decides, in a new sandbox where no stage ran.

> **The bundled tasks point at a private repo.** All three tasks in `evals/tasks/` target `alonbaron/harness-fixture`, which you cannot clone. The commits they need are in this repo as a git bundle, so you can [run them from your own copy](#the-bundled-tasks-from-your-own-copy), or write [your own tasks](#your-own-tasks).

```
node src/eval.ts validate [--task <id>]
node src/eval.ts score <run id> --task <id> [--wave <name>]
```

| Command | Reads | Writes | Sandbox | Exit |
|---|---|---|---|---|
| `validate` | `evals/tasks/<id>/task.json` and `check.mjs`, the task's repo | `evals/tasks/<id>/validated.json`, only for a task whose three results are right | one, `score-validate-<time>`, removed at the end | 0 every task proved, 1 a task refused, 2 bad arguments or no sandbox |
| `score` | `runs/<run id>.jsonl` and `.log`, the task folder with its `validated.json`, the run's tag `eval-<run id>` in the task's repo | one JSON line on stdout; with `--wave`, the same line appended to `evals/results/<name>.jsonl` | one, `score-<run id>`, removed at the end; none for a lost run or a run that pushed nothing | 0 a row was written, 2 the run or the task was refused, no row |

`--tasks`, `--runs` and `--results` point the commands at other folders.

`validate` proves a checker before anything is scored with it. The checker has to exit 1 on the task's base commit, 0 on the golden solution, and 1 on the golden with the files under test taken back from the base. Any other code refuses the task. `score` will not take a task without a `validated.json`, or one whose checker or base changed after it was written.

`score` first sorts the run into scored or lost from its `run-end` row. A lost run (a setup failure, a usage limit, an interrupt) gets a row with its cost and no verdict. A scored run gets nine checks, K1 to K9, read from the result's tree and from exit codes the scorer took itself. `solved` is K1 to K6. A check that could not be read is `null`, and one `null` among K1 to K6 leaves `solved` at `null` unless another of them is already false. What the stages reported about themselves sits in the row's `claims`, apart from the checks, and `verdicts` W1 to W7 says for each claim whether the check behind it agrees.

Neither command starts a model or pushes anything. The result's code, its tests and the checker all run through `sbx exec` in the score sandbox, never on your machine.

"Held out" means that harness never copies a checker into a run's sandbox or into the repo being built. The bundled checkers are readable in this repo, so keep your own somewhere a run cannot fetch them.

### The bundled tasks, from your own copy

Create an empty GitHub repo that your `sbx` GitHub secret can read and push to. Then, from this folder, with your repo's url in place of `https://github.com/<you>/<repo>.git`:

```
git clone --bare fixtures/build-loop-fixture.bundle ../fixture.git
git -C ../fixture.git push https://github.com/<you>/<repo>.git \
  0b89a32a42e03a1a601349000e1931d8c9c651c3:refs/heads/main \
  0b89a32a42e03a1a601349000e1931d8c9c651c3:refs/heads/base/1.2 \
  283c36cbfd35e0d93f4da6c563429ca809adb031:refs/heads/base/1.3 --tags
cp -r evals/tasks ../my-tasks
```

The push makes the two base branches, which the bundle does not have, and sends the golden solutions as tags. `main` is there to be the repo's default branch: a run with `--result-tag` stops when the remote names none.

In each `../my-tasks/<id>/task.json`, change `repo` to your url and nothing else. Then pass the folder:

```
node src/eval.ts validate --tasks ../my-tasks
node src/eval.ts score <run id> --task T1 --tasks ../my-tasks
```

The copied `validated.json` files still count, because `score` compares only the checker and the base commit. When you run `validate`, K6 reads `no` on the goldens: their commits carry the fixture owner's name, not yours. That does not refuse a task.

These steps were checked on 2026-12-26 against a local git repo, with a stand-in for `sbx`. `validate` has not been run from such a copy in a real sandbox.

### Your own tasks

There is no flag that swaps the repo: each task names its own in `task.json`. So make a folder of tasks and pass it with `--tasks <dir>`. Each task is a subfolder named after its id, holding a checker and a `task.json` with the same fields as the [bundled ones](evals/tasks/T1/task.json): an https `repo`, the TODO `row`, its `kind` (`bugfix` or `feature`), the `baseBranch` and full `baseCommit`, a `golden` ref, the `checker` file name, the `underTest` paths, `setup`, `verify` (`test` and `lint`), `maxCost` and `maxMinutes`.

The scorer also expects the repo to look like one the build loop works on:

- the score sandbox is the stock `sbx` image with node and npm added, so `verify` has to work with that; a task's `setup` is not run there
- `TODO_WORKFLOW.md` has the row, and the result marks it `[FINISHED - PENDING MERGE]`
- tests live under `test/`
- every commit past the base carries your `git config user.name`, with no trailers and no mention of AI

To produce a run that can be scored, pass the task's repo, base branch and row to `src/run.ts` along with `--result-tag`. The clone has to be at `baseCommit`. The bundled baseline also uses `--parallel-lenses --profile engine --no-gate`.

## Tests

```
npm test
```

This runs `node --test "test/*.test.ts"`. The tests need an alon-skills checkout beside this repo, or its path in `ALON_SKILLS_DIR`. They run the orchestrator against `test/fake-sbx.mjs`, a stand-in for `sbx` that records every call and answers each stage with a canned result. No sandbox, no model, no network. `test/eval.test.ts` does the same for the scorer and the two eval commands, and runs each checker on small modules written in the test file. Five tests need Linux or macOS and are skipped on Windows: that the stage runner kills what a stage left in its process group, and the four that send the watchdog a signal.

`test/exit-check.mjs` is not part of `npm test`. It checks a finished run of the slug fixture; `test/exit-facts.mjs` holds the parts of it that read the ledger and the log. Four of its checks run code from the pushed branch (its `src/slug.js`, `npm test`, `npm run lint`), and an unattended run wrote that code. The script leaves those four out, prints `SKIP` for each and exits 1 unless you pass `--run-on-host`, which runs them on your machine outside any sandbox. Read the diff before you pass it.

`fixtures/build-loop-fixture.bundle` is that slug fixture as a git bundle: branch `feature/slug` at 0b89a32, and an earlier Claude Code run's results as the tags `claude-code-run-1.2` and `claude-code-run-1.3`. The [bundled eval tasks](#the-bundled-tasks-from-your-own-copy) can run from it.

## Status and design docs

Version 0.1.0; see [CHANGELOG.md](CHANGELOG.md). The runtime, the usage gate and the watchdog are built. Of the eval, `validate` and `score` are built. `eval run` and `eval report`, which would drive and compare many runs, are not, and no eval run has been made yet.

These documents are the project's working design history. Harness PR numbers and commit hashes refer to the private pre-release history, which is not public.

- [docs/phase-1-audit.md](docs/phase-1-audit.md): the audit it started from, the phase plan, and what was verified about `sbx` and `claude -p`
- [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md) and [ARCHITECTURE_ROADMAP.md](ARCHITECTURE_ROADMAP.md): invariants, decisions and architecture
- [docs/task-profiles.md](docs/task-profiles.md): profiles, the usage gate and the watchdog
- [TODO_WORKFLOW.md](TODO_WORKFLOW.md) and [docs/handoff.md](docs/handoff.md): the task table and the log

They also describe a "roster", a set of HTML pages for watching runs. It was removed; `tracker.mjs --ledger` replaced it.

## License

MIT. See [LICENSE](LICENSE).
