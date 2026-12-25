# Task profiles: the harness side

Part C of [SOURCE_OF_TRUTH.md](../SOURCE_OF_TRUTH.md) and [ARCHITECTURE_ROADMAP.md](../ARCHITECTURE_ROADMAP.md), merged to `main` on 2026-12-14 (harness PR #16, claude-skills PR #45). The full flow is in claude-skills [docs/task-profiles.md](https://github.com/alonbaron/claude-skills/blob/main/docs/task-profiles.md). That covers the profiles, the classifier, the plain `claude -p` flow with prompt-generator's light mode, and the batch review with the official pr-review-toolkit plugin. This page covers what `src/run.ts`, `src/usage.ts` and `src/watch.ts` do around it.

## Profiles in `src/run.ts`

| Flag | What it does |
|---|---|
| `--profile <auto\|engine\|mechanical\|docs\|fix>` | The loop's profile for every row. It beats `profile` in `--config`. With neither, the loop's default `auto` classifies each row. |
| (none) | Stages run one at a time, so one `claude` process runs at once. |
| `--parallel-lenses` | The refute lenses run side by side, as they did before profiles. |
| `--no-gate` | Skips the usage gate and every usage reading. |

The build stage's model per profile, as a run of `src/run.ts` gets it. The harness passes the loop a flat `models.build` of `opus`, which the loop applies to the engine profile only (Alon, 2026-12-15). A flat `build` in `--config`'s `models` beats it.

| Profile | Build stage | Set by |
|---|---|---|
| engine (and a row `auto` classifies as engine) | opus, effort medium | the harness |
| mechanical | opus, effort medium | the loop |
| docs | sonnet, effort low | the loop |
| fix | sonnet, effort medium | the loop |

The eval keeps its Part B baseline: every cell runs with `EVAL_RUN_FLAGS` from `src/score.ts`, which is `--result-tag --parallel-lenses --profile engine --no-gate`.

Without `--result-tag` or `--verify-gate`, the branch is pushed after each stage that ends `ok`. A run that a usage limit, a cap, a failure or Ctrl-C cuts short, after one of those pushes, ends its log with `resume: <command>`. That command is the same arguments with `--branch <branch> --task <row>`, and the loop picks the row up from its `.build-loop/<row>.json`.

## The usage window: `src/usage.ts`

A run may take the 5-hour window up to 100%. It must not start if its estimate would hit the limit before it finishes. The weekly (7-day) window counts too: at or above `HARNESS_WEEKLY_MAX` (a number from 0 to 100, default 98) the gate says `wait` and names the weekly reset. With no 7-day reading that check is skipped.

| Command | What it prints | Exit |
|---|---|---|
| `node src/usage.ts probe` | window %, reset time (local), weekly %, source | 0 |
| `node src/usage.ts gate [--profile p] [--tasks n] [--runs dir]` | the verdict, the window, the estimate and where it came from | 0 ok, 3 wait, 4 unknown |
| `node src/usage.ts log [--runs dir]` | `runs/sessions.tsv` as a table | 0 |
| `node src/usage.ts stats [--runs dir]` | per profile: runs, done, median window delta per row, median cost | 0 |

The reading comes from `GET https://api.anthropic.com/api/oauth/usage`, using the OAuth token Claude Code keeps in `~/.claude/.credentials.json`. On a 401 it runs one `claude -p --model haiku --strict-mcp-config ok` to refresh the token and tries once more. The token is never printed or written. If there are no credentials or the request fails, the source is `unavailable`, and the gate says `unknown` along with the estimate it would have used.

Estimates per row, in % of the window: mechanical 5, fix 5, docs 2, engine 25, and `auto` counts as engine. A light profile (mechanical, fix, docs) with more than one row adds 29 for the batch review. That number is a single measurement: on 2026-12-14 the batch review of six PRs in another project took 29% of the window ($16.30), and the fixer after it took 12% ($4.82). The gate has no separate prior for that fixer. Once a run of a profile ends `done` with readings before and after, the median logged delta per row replaces that profile's prior.

`src/run.ts` asks the gate before it opens a ledger. `wait` exits 3 without writing anything. `unknown` is logged and the run goes ahead. Every run then appends one row to `runs/sessions.tsv`: start, end, run id, repo, rows, profile, build model/effort, window before, after and delta, cost, minutes, outcome (`done`, `limit`, `cap`, `failed`, `interrupted`) and the run it resumed from.

## The watchdog: `src/watch.ts`

```
node src/watch.ts [--max-restarts 3] [--dry-run] -- <src/run.ts arguments>
```

| Step | What happens |
|---|---|
| 1 | Takes `runs/watch.lock`, so only one watchdog runs at a time. A lock left by a dead process is taken over. |
| 2 | Asks the gate (for the run's rows, and the profile from `--profile` or else `--config`) and waits while it says `wait`: until `resets_at` + 2 min, or in 10-minute polls when there's no reset time. |
| 3 | Starts `node src/run.ts`. Its output is shown as it comes and kept. |
| 4 | Exit 0: done. Exit 2, or exit 1 without a usage-limit line: stops. |
| 5 | Usage limit: asks the gate. If it says `wait`, waits until `resets_at` + 2 min (no reset time: polls every 10 minutes for up to 5 h 2 min). If it says `ok`, the limit was a short throttle and the restart is immediate. Either way the restart takes `--branch` and `--task` from the run's `resume:` line. |
| 5a | A `--tasks n` run resumed on its cut row builds that row only. Once it exits 0, the watchdog adds up the `rows closed:` lines of every run and, if rows are left, starts the first arguments again with `--tasks <left>`. That counts as a restart. |
| 6 | Cap (exit 4), interrupted (130), or the run's own gate said wait (3): restarts once the gate allows. |
| 7 | Gives up after `--max-restarts` restarts. |
| Ctrl-C or `kill` (on Windows, Ctrl-C only) | Stops the run first: its sandbox is stopped, its ledger is closed and its `resume:` line, if it pushed a branch, is shown. Then the watchdog frees the lock and exits 130. Nothing restarts. A second signal exits at once, without waiting for the run. If the signal comes while `sbx create` is still running, check `sbx ls` afterwards: the run doesn't stop a sandbox that isn't up yet. |

`--dry-run` asks the gate, prints the command it would start, and starts nothing. The watchdog only reads what the run printed, never the ledger. It never pushes or merges anything.

## Merging

PRs merge with merge commits only: `gh pr merge <N> --merge`. Never squash or rebase.
