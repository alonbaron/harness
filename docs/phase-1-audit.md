# Harness Phase 1 — Audit of alon-skills v3.3.0

Repo: `alonbaron/claude-skills` @ `ab021b2` (v3.3.0, 2026-11-15). Audit date: 2026-12-08.
Everything under "Findings" was read from the repo at that commit. Everything under "Open-source landscape" comes from web sources listed at the end.

## 1. Verdict in one paragraph

alon-skills is already a user harness, and a strong one. The build loop has orchestration, model tiering, adversarial verification, repo-resident state and a measured eval suite, which is more than most published "harness engineering" examples. The gaps are all in the outer ring: **rules that are prose instead of enforced**, **no isolation** (the loop runs `--permission-mode auto` on the host), **no hard cost or time caps** in the driver, and **observability that scrapes an undocumented internal journal**. The loop also depends on Claude Code's Workflow tool, which leaks the launching user prompt into every stage. Phases 2–5 close those gaps, ending in a standalone runtime that keeps the existing skills and loop logic.

## 2. Inventory

| Piece | Files | Size | Harness role |
|---|---|---|---|
| 6 skills (architect, review-swarm, ask-the-council, prompt-generator, up-to-date, ponytail) | `skills/*/SKILL.md` | 799 lines | Guides (feedforward) |
| Build loop: plan → scout → spec → research → build → measure → refute (≤6 lenses) → arbiter → fix (≤2 rounds) → close | `workflows/build-loop.js` | 778 lines | Orchestration + verification |
| Headless driver: one `claude -p` per task, lock file, log, attribution settings | `scripts/autobuild.mjs` | 361 lines | Runtime wrapper |
| Tracker (HTML/PNG/watch) | `scripts/tracker.mjs` | 1347 lines | Observability |
| workflow-watch mod (live pane) | `mods/workflow-watch/` | ~2250 lines + 8 test files | Observability / UI |
| Eval suite: 19 cases, with/without-plugin arms, CI on GitHub runner | `evals/`, `.github/workflows/evals.yml` | 19 cases | Sensors for the harness itself |
| Rejected-changes log | `evals/rejected-changes.md` | append-only | Learning loop ("mistakes as permanent signals") |
| Listing-length CI check | `.github/workflows/listing-length.yml` | — | Deterministic gate |

## 3. Gap matrix

Components follow the common harness taxonomy (task spec, context, tools, memory/state, verification, permissions, sandbox, budgets, observability, failure attribution, evals).

| Component | Status | Evidence in repo | Gap |
|---|---|---|---|
| Task specification | ✅ Strong | architect templates; spec stage writes an 8-section `spec.md` with acceptance criteria | — |
| Context selection | ✅ Strong | fresh subagent per stage; scout returns locations, not contents; shared `COMMON` prefix for prompt cache | — |
| Tool access | ⚠️ Partial | `allowed-tools` / `disallowed-tools` only on review-swarm and up-to-date | Loop stages get every tool; scoping is prose ("Do not invoke skills…") |
| Project memory / task state | ✅ Strong | `TODO_WORKFLOW.md`, `docs/handoff.md` + Reusable patterns, `plan.json`, resume rules | Known bug: close sometimes files an open item as a pattern (README, 2026-11-12) |
| Verification (sensors) | ✅ Strong | refute lenses, evidence-weighted merge, base-commit check, adversary test, arbiter | Lenses are LLM sensors; no deterministic post-build gate outside the model's own report |
| Policy enforcement | ❌ Prose only | `COMMON`: "never commit to main, never force-push, never delete branches, never skip hooks" | No PreToolUse hook enforces it; a stage that ignores the line is not stopped |
| Permissions | ❌ Vendor default | driver runs `--permission-mode auto --allowedTools Workflow` | No own permission policy; no path allowlist |
| Sandbox / isolation | ❌ None | runs in the user's real repo on the host | Biggest risk for "works autonomously" |
| Budgets | ⚠️ Partial | token gates only when the session sets `budget.total`; driver sets a 2 h wait ceiling | No $ cap per task or per run, no turn cap, no wall-clock kill per stage |
| Observability | ⚠️ Fragile | tracker + mod read `~/.claude/projects/**/journal.jsonl` | README: layout is internal and undocumented; driver "goes quiet" when it changes. No standard trace format |
| Failure attribution | ⚠️ Per run only | handoff entries, autobuild.log, cost line per session | No cross-run ledger: which stage fails, cost per stage over time, lens hit-rate |
| Runtime independence | ❌ Coupled | depends on Claude Code's Workflow tool + `agent()`/`parallel()` globals | In-session prompt leak (measured 2026-10-04) is a harness bug you can't fix from outside |
| Evals | ✅ Strong | 19 cases × 2 arms, CI, rejected-changes log | Build loop itself has no eval case (only manual measured runs) |

## 4. What to keep exactly as it is

- The stage design and model tiering in `build-loop.js`: port it, don't redesign it.
- The repo contract (TODO, SoT, handoff, Commands table). It is the harness's memory and it already works across sessions.
- The eval discipline: one property per grader, with/without arms, rejected-changes log.
- The attribution settings trick in the driver (measured to work).

## 5. Open-source landscape — what to borrow, not adopt

| Project | License | Borrow | Don't |
|---|---|---|---|
| **Claude Agent SDK** (TS/Python) | Anthropic Commercial Terms (free to use, not OSI open source) | The runtime for Phase 4: same loop/tools as Claude Code, hooks, permission callback, plugin loading, spend caps. Loads alon-skills as a plugin | — |
| **Pi** (`earendil-works/pi`) | MIT | Read the core (4 tools, <1k-token prompt) and its ~50 example extensions: permission gates, path protection, sandboxing, sub-agents | Switching to it means giving up Claude Code plugin compatibility |
| **mini-swe-agent** | MIT | The ~100-line core loop as the study text for "how a harness loop actually works" before writing yours | Not a base for multi-stage orchestration |
| **OpenHands** | MIT | Event-stream architecture and its Docker runtime design | Too large to fork for a personal harness |
| **OpenCode** / **Codex CLI** | MIT / Apache 2.0 | Plan-agent vs build-agent split; Codex's sandbox policy model | — |
| **microsandbox** | open source, libkrun/KVM microVMs, OCI images | Phase 4 isolation upgrade after Docker | Needs KVM (Linux, or Mac); Windows only through WSL2 with nested virtualization |
| **E2B** / **CubeSandbox** | Apache 2.0 | Option if you want a sandbox API instead of running Docker yourself | — |
| **Langfuse** | MIT, self-hostable | OpenTelemetry trace sink; has a Claude Agent SDK integration | Optional — your own tracker can consume the same OTel spans |

**Recommendation (revised 2026-12-08, see section 7):** build `harness` as our own TypeScript orchestrator that runs each stage as an unmodified `claude -p` process on the Max subscription, inside a Docker Sandboxes (`sbx`) microVM, exporting **OpenTelemetry** spans, with alon-skills as the plugin it loads. The Claude Agent SDK stays an optional backend for API-key runs only. Study mini-swe-agent and Pi first so you understand every line of the loop you're replacing.

## 6. Phase plan

| Phase | Deliverable | Exit check |
|---|---|---|
| 1. Audit | This document | You approve the gap matrix and the base choice |
| 2. Enforce | `hooks/` in alon-skills: PreToolUse git-policy guard (main, force-push, branch delete, `--no-verify`), path guard for TODO/handoff writes outside the stage that owns them (plan and close for the TODO row, since plan sets it `[IN PROGRESS]`; close alone for the handoff log); driver flags `--max-cost`, `--max-minutes`; fix the close-stage pattern bug | A scripted test makes each forbidden action and sees it blocked; a run over the cap stops with a clear reason |
| 3. State & observability | Run ledger `runs/<id>.jsonl` (stage, model, effort, tokens, $, duration, outcome) + `ledger report` (failure attribution across runs); OTel export | Tracker reads the ledger instead of the internal journal |
| 4. Own runtime | `harness`: TypeScript orchestrator porting the build-loop stages, one `claude -p` per stage with its own settings, hooks and caps, each run in a fresh `sbx` microVM (clone in, push out) | The same fixture repo as STEP9 builds a row end to end; the result matches the Claude Code run; nothing reaches the host except `git push` |
| 5. Interface | Agent roster UI (Grok-style) over the ledger + live OTel stream, reusing workflow-watch cards | Live run visible per agent; past runs browsable |

Note, 2026-12-08, on Phase 4 as built: the stages were not ported. `src/loop.ts` loads the plugin's `workflows/build-loop.js` unchanged and runs it with its own `agent`, `parallel`, `log`, `args` and `budget`. Every stage gets the same settings file, `vm/stage-settings.json`; settings per stage were left out for now.

Note, 2026-12-09, on Phase 5: row 5 names a live OTel stream, and there is none. `scripts/ledger.mjs export` is a batch over finished stages (`toOtlp` skips a stage that is still open). Alon decided the same day that the roster's live source is the ledger tail, which gets a row when a stage starts and another when it ends, and that OTel stays the batch export. He also decided that Phase 5 lives in this repo and that its host is a local browser page. Of the workflow-watch cards, `linesPanel` and `usagePanel` are reused, loaded unchanged. The decisions are D1 to D3 and D10 in [SOURCE_OF_TRUTH.md](../SOURCE_OF_TRUTH.md) section 4.

Note, 2026-12-10, on Phase 5's exit check: "Live run visible per agent; past runs browsable" was checked on merged `main` at `d4d4cfc`. `node --test "test/*.test.ts"` and `node test/roster-exit-check.mjs --plugin ../claude-skills` passed. Alon ran the check's `--demo` and saw the six things it lists. He then watched a real run live on the roster, `20261210T084054750Z-15740` (fixture row 1.2, 14 stages, $3.87), with a card for each agent. The four earlier runs in `runs/` are listed on the index and open from it. The record is the 2026-12-10 entry of [handoff.md](handoff.md).

Note, 2026-12-15, on Phase 5: the roster was removed (Alon's decision, tracker and roster removal). claude-skills `scripts/tracker.mjs --ledger` is the single viewer of a run.

Note, 2026-12-10, on Phase 6: the table above ends at row 5. Alon approved a sixth phase on this day, and its row reads: "6. Evaluate. A build-loop eval: tasks with held-out checkers, a gate the harness runs, a scorer in its own sandbox, a driver for a baseline and arms. Exit: an arm's effect on solved, wrong claims and cost is reported next to the spread of baseline reruns of the same tasks, and no number in the report comes from a stage's own claim." It lives in this repo and changes nothing in alon-skills. The design is Part B of [SOURCE_OF_TRUTH.md](../SOURCE_OF_TRUTH.md) (sections 6 to 10) and of [ARCHITECTURE_ROADMAP.md](../ARCHITECTURE_ROADMAP.md) (sections 8 to 16), and the tasks are 6.0 to 6.9 in [TODO_WORKFLOW.md](../TODO_WORKFLOW.md). None of it is built yet.

## 7. Decisions (settled 2026-12-08)

1. **Auth: subscription only through the unmodified `claude` binary.** Claude Code's Legal and compliance page (read 2026-12-08) scopes OAuth to "ordinary use of Claude Code and other native Anthropic applications", tells developers building on the Agent SDK to use API keys, and explicitly allows a user to sign in to the unmodified Claude Code binary with their own subscription, including where a platform hosts it. So: the harness orchestrator is our own code, and every model call goes through a `claude -p` process signed in with the owner's Max plan. The Agent SDK becomes an optional backend that runs only with an API key. Limits assume ordinary, individual usage, so the Phase 2 caps also protect the plan's 5-hour and weekly limits.
   - Consequence for Phase 4: the orchestrator sequences stages itself (one `claude -p` per stage) instead of using the Workflow tool. This also removes the in-session prompt leak.
2. **Environment: Docker Sandboxes (`sbx`) on the Windows desktop.** Each run gets a microVM with its own kernel, filesystem, network policy and private Docker daemon; it uses the Windows Hypervisor Platform. The orchestrator runs on the host; agents run only inside the sandbox; repos reach it by git clone/push, not by mounting Windows folders. Fallback if `sbx` won't run on Windows 11 Home: a dedicated WSL2 distro as the agent host with Docker Engine inside it.
   - Finding from the smoke test: `sbx` syncs the folder it is launched from into the VM as the workspace (the sandbox saw the host path of that folder). So the harness never launches `sbx` from a real project folder: it launches from a disposable, empty run folder, the agent `git clone`s inside the VM, and changes leave only by `git push`.
3. **Repo: new repo `alonbaron/harness`.** alon-skills stays the plugin (skills, hooks, loop logic); harness is the runtime that loads it.

Note, 2026-12-08, on Phase 4 as built: only the repo being built reaches the sandbox by git. It is cloned there over https and pushed with the `sbx` GitHub secret (section 8), which is also what lets a private repo such as the fixture be built. The plugin's `.claude-plugin/` and `hooks/` and this repo's `vm/` are copied in from this machine with `sbx cp`; the loop script itself runs on the host and never enters the sandbox. Nothing is copied out.

## 8. To verify in Phase 4 before building on it

- ~~`claude -p` flags for structured output and per-call limits (JSON schema output, max turns, max budget) on the installed CLI version.~~ **Verified in part 2026-12-08**, CLI 2.1.339 inside the sandbox (the host has 2.1.328), three haiku calls, $0.018 reported in total. `--json-schema <schema>` works: the result document carries the object as `structured_output` and the same text in `result`. `--max-budget-usd` and `--effort` are accepted. `--max-turns 1` is accepted although `claude --help` does not list it; the call needed one turn, so whether it is enforced is not known. Not reproduced here: a run past its budget (a seven-turn haiku call cost $0.0069 against a $0.01 budget and ended normally). The harness relies on the 2.1.328 measurement for that case: exit 1 with subtype `error_max_budget_usd`. The result document also gives `total_cost_usd`, `num_turns`, `usage` and `modelUsage` per process, which is where a stage row's cost comes from.
- ~~Running `claude -p` headless inside an `sbx` sandbox from a host script, with the subscription login (`/login` inside the sandbox; Docker says the token stays on the host).~~ **Verified 2026-12-08:** `sbx exec -i <sandbox> ...` from a host script ran `claude -p` with the prompt on stdin and no `/login`; `sbx inspect` shows `Auth mode: oauth · anthropic`, and `sbx secret ls` on the host shows the `anthropic` secret. The sandbox's own guidance says its credential files hold sentinels that the proxy swaps. `GH_TOKEN` inside is a placeholder too: its hash differs from the host's `gh auth token` and GitHub answers 401 to it. A plugin loaded with `--plugin-dir` runs its PreToolUse hook under the sandbox's `bypassPermissions` default: the guard refused `git push --force`.
- ~~`sbx` on Windows 11 Home~~ **Verified 2026-12-08:** Windows Hypervisor Platform enabled; `sbx` v0.55.0 installed via winget; network policy Balanced; sandbox `smoke` booted Claude Code v2.1.339 signed in with Claude Max (bypass permissions on by default). Inside: `uname` = `Linux smoke 7.0.14-sailor.8-x86_64-4k` (own kernel, so a microVM, not WSL or Windows), user `agent`, OS Docker Hardened Images / Debian 13 (trixie). Note: the base image is Debian 13, not the Ubuntu 25.10 named in Docker's older Desktop docs.
- **Found while verifying, 2026-12-08** (sbx v0.55.0):
  - `sbx create claude` with no path mounts no workspace (`Workspace: -`). With `--skills off` nothing of the host is mounted (`Configured host mounts: none`); without it the sbx skills store is mounted read-only at `~/.claude/skills`. The harness still launches `sbx` from a new empty folder, as section 7.2 says.
  - The image has git, gh, Python and Docker but no node. `sudo apt-get install -y nodejs-24` takes about 10 s; npm is a separate package. For a few seconds after `sbx create` the sandbox's own apt-get holds the lock, so an install has to retry.
  - An idle sandbox stops itself after a few minutes; the next `sbx exec` starts it again with its files intact.
  - A stage runner that leads its own process group can stop everything a stage started: `sleep 301 & sleep 302` was gone after the 2 s limit, exit code 124.
  - A GitHub push needs `sbx secret set github` on the host. A fine-grained token limited to the repo being built keeps a stage from reaching other repos.

## Sources

- Böckeler, *Harness engineering for coding agent users* — https://martinfowler.com/articles/exploring-gen-ai/harness-engineering.html
- Trivedy, *The Anatomy of an Agent Harness* — https://www.langchain.com/blog/the-anatomy-of-an-agent-harness
- Osmani, *Agent Harness Engineering* — https://addyosmani.com/blog/agent-harness-engineering/
- Zhong & Zhu, *AI Harness Engineering* (arXiv 2605.13357) — https://arxiv.org/html/2605.13357
- Claude Agent SDK overview — https://platform.claude.com/docs/en/agent-sdk/overview ; repo/license — https://github.com/anthropics/claude-agent-sdk-typescript
- Pi — https://agentic-ai.readthedocs.io/en/latest/AgentHarness/pi-dev/ ; https://flaviocopes.com/pi/
- Harness comparisons — https://futureagi.com/blog/best-agent-harness/ ; https://www.datacamp.com/blog/top-open-source-ai-agent-harnesses
- microsandbox — https://github.com/superradcompany/microsandbox ; https://docs.vultr.com/how-to-set-up-agent-sandboxing-on-vultr-cloud-compute
- E2B — https://e2b.dev/open-source ; CubeSandbox — https://dev.to/andrew-ooo/cubesandbox-review-tencents-sub-60ms-ai-agent-sandbox-5ch2
- Langfuse — https://langfuse.com/resources/engineering/open-source-llm-observability ; https://langfuse.com/integrations/frameworks/claude-agent-sdk
