#!/usr/bin/env node
// harness: runs the alon-skills build loop on a repo, one `claude -p` process per stage, inside a fresh Docker
// Sandboxes (`sbx`) microVM. The repo is cloned inside the sandbox and leaves it by `git push` only.
//
//   node src/run.ts --repo <git url> --plugin <alon-skills checkout> [options]
//
//   --repo <url>          the repo to build, as the sandbox will clone it (https)
//   --branch <name>       the branch to clone (default: the remote's default branch). A feature branch an earlier
//                         run pushed resumes that row: the loop reads its .build-loop/<id>.json and skips the stages
//                         recorded complete
//   --plugin <path>       the alon-skills checkout on this machine: its workflows/build-loop.js is the loop, its
//                         hooks/ and scripts/ go into the sandbox, its scripts/ledger.mjs writes the ledger
//   --task <id>           build that TODO row only
//   --tasks <n>           up to n rows in this run (default 1)
//   --profile <name>      auto | engine | mechanical | docs | fix: the loop's profile for every row (default: what
//                         --config says, else the loop's own default, auto, which classifies each row). It beats a
//                         "profile" in --config; "rowProfiles" there still picks one row's profile
//   --parallel-lenses     run the loop's parallel stages (the refute lenses) side by side, as before profiles.
//                         Without it every stage runs alone, one claude process at a time
//   --config <file>       JSON merged into the loop's options (models, efforts, rowProfiles, maxFixRounds,
//                         skipLenses, scratch). pluginRoot and pushEachStage are the harness's: it sets them last.
//                         The engine profile's build runs on opus unless "models" there sets a flat "build"
//   --setup <command>     a shell command run in the cloned repo before the first stage (repeatable), for the
//                         toolchain the repo's own commands need
//   --max-cost <usd>      stop once the cost claude reported for the run's stages reaches this
//   --max-minutes <min>   stop once the run has taken this long (without it, each stage alone is stopped after 60
//                         minutes, which fails the run)
//   --runs <dir>          where the ledger and the log go (default: runs/ beside src/)
//   --result-tag          clone the --branch alone, with no tags, and push what the loop built to the tag
//                         eval-<run id> in place of a branch: each run's result is a ref of its own
//   --verify <command>    a shell command the harness runs itself in the cloned repo (repeatable), with no model:
//                         after the build stage returns ok, after each fix stage, and after the loop ends, before
//                         the push. Each of those is a "gate" row in the ledger that holds every command's exit code
//   --verify-gate         with --verify: when the last gate, the one before the push, is not ok, push nothing and
//                         end the run as failed. Without it a gate only records
//   --no-gate             start without asking the usage gate (src/usage.ts) and without reading the usage window
//                         before or after; the eval's runs use it (EVAL_RUN_FLAGS in src/score.ts)
//
// What one run does, in order:
//   1. sbx create, from a new empty folder, with no workspace and no skills mount; then sbx inspect, and the run
//      stops unless it says "Workspace: -" and "Configured host mounts: none"
//   2. in the sandbox: install node (the stage runner and the plugin's guard hook need it)
//   3. copy in: the plugin's .claude-plugin/, hooks/ and scripts/ (scripts/affected-tests.mjs is what a light build
//      runs), and this repo's vm/ (the stage runner, the stage settings);
//      the same copy is made again before each later stage, so a stage runs on this machine's files, not on what
//      an earlier stage left there
//   4. in the sandbox: git clone the repo (with --result-tag: --single-branch --no-tags, so no other branch and no
//      earlier result comes in with it), set the owner's git identity, run the --setup commands
//   5. run the plugin's build-loop script, with pluginRoot /home/agent/plugin and pushEachStage false (the stages do
//      not push; the harness does); each stage it asks for is one, and only one runs at a time unless
//      --parallel-lenses is given
//        claude -p --model <alias> --effort <level> --output-format json --json-schema <the stage's schema>
//                  --plugin-dir <plugin> --settings <stage settings> [--max-budget-usd <what is left of --max-cost>]
//      in the cloned repo, with ALON_SKILLS_GUARD=1 and ALON_SKILLS_STAGE=<stage> so the guard hook knows the stage,
//      the prompt on stdin, and a ledger row per stage with the cost that process reported
//      With --verify, a gate follows a build stage that returned ok, each fix stage, and the end of the loop: every
//      command is run in the cloned repo as "bash -lc <command>", through the stage runner, which stops it and its
//      process group after 5 minutes. The gate's ledger row has the phase Gate, a cost of 0 and the result
//      { ok, moment, head, commands: [{ command, exit, timedOut, ms }], diff: { files, lines } }. A stage is told
//      nothing about a gate, and the loop is handed the stage's result as it was. The batch fix (fix:batch:r1) is
//      no row's: its gate is gate:batch-fix1.
//      After each stage whose ledger row is ok, a run without --result-tag pushes the branch the loop has checked
//      out, by the push of step 6, so the work survives a cut run. A protected branch is skipped; a failed push is
//      a log line, and the run goes on. With --result-tag or --verify-gate nothing is pushed before step 6.
//   6. in the sandbox: git push <the --repo url> refs/heads/<b>:refs/heads/<b>, where <b> is the branch the loop
//      left checked out; never main, master or the remote's default branch, never forced. The url and both sides of
//      the refspec are spelled out, so a remote.origin.push or a changed "origin" in the repo cannot move the push
//      to another branch. A stage can still run its own git push: branch protection on the remote is what keeps
//      main safe from a stage that sets out to reach it.
//      With --result-tag the right side is refs/tags/eval-<run id>, and no branch is pushed. That push is not forced
//      either, and git turns down a push to a tag that exists, so a result is never overwritten.
//      With --verify-gate there is no push of either kind when the gate after the loop is not ok.
//   7. sbx rm
// A run that a cap, a usage limit or a failure ended makes no push at its end and stops its sandbox without removing it, so
// what the stages left can be looked at ("sbx exec <name> ...") before "sbx rm <name>". When a branch was pushed
// after a stage, the run's last log line ends with "resume: <command>": these arguments with --branch <that branch>
// --task <the row>, which starts a new run from the pushed state. An interrupted run (Ctrl-C) prints it too.
// The line before the last is "rows closed: <n>", the rows whose close stage came back ok in this run.
//
// Caps cover the whole run. Before a stage starts, the cost reported so far is checked against --max-cost, and the
// stage gets what is left as its own --max-budget-usd (split between stages that run side by side under
// --parallel-lenses; a stage that runs alone gets all of it). claude checks
// that budget between model calls, so one call can overshoot it. A stage that claude stopped at its budget ends the
// run only when under a cent of --max-cost is left; a stage that used up its share while the run has more is a
// stage that returned nothing, which the loop handles. --max-minutes is wall-clock time: the stage
// runner stops claude and its whole process group inside the sandbox, and the sandbox is stopped after it.
//
// Exit codes: 0 the loop ran to its own end; 1 a stage process ended without a result document, a close stage
// failed, a usage limit was hit, or --verify-gate found the last gate not ok; 2 bad arguments or setup; 3 the usage
// gate said wait; 4 a cap ended the run.
//
// The usage gate (src/usage.ts, SoT PD2, PD7): before the ledger is opened, the 5-hour and 7-day windows are read,
// and the run starts only if the 5-hour window so far plus the estimate for its rows stays <= 100% and the 7-day
// window is below HARNESS_WEEKLY_MAX (default 98; no 7-day reading skips that check). "wait" exits 3 with nothing written;
// "unknown" (no reading) is a log line, and the run starts. Every run, gated or not, ends with one row in
// <runs>/sessions.tsv: its rows, profile, cost, minutes, outcome, and the window before and after when it was read.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runLoop, type StageOptions } from "./loop.ts";
import { LIMITS, sandbox, type ExecResult } from "./sandbox.ts";
import { appendSession, canStart, exitAfterFetch, probe, sessionsPath, type Usage } from "./usage.ts";
import { quoteArg } from "./watch.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const VM = { home: "/home/agent", plugin: "/home/agent/plugin", tools: "/home/agent/harness", repo: "/home/agent/repo" };
// A sandbox runs its own apt-get as it boots and holds the lock for a few seconds (measured 2026-12-08, sbx v0.55.0:
// "Could not get lock /var/lib/apt/lists/lock" 6 s after create), so the install is tried again for up to 2 minutes.
const NODE_SETUP = "command -v node >/dev/null || for i in $(seq 1 24); do sudo apt-get update -qq && sudo apt-get install -y -qq nodejs-24 && break; sleep 5; done; command -v node >/dev/null";
// A run with no --max-minutes still stops a stage that hangs: this is each stage's own limit then.
const STAGE_LIMIT_MIN = 60;
const PROTECTED = new Set(["main", "master"]); // and the remote's default branch, read after the clone
// What the sandbox says the branch is goes into a refspec: one that is not a plain branch name (a ":", a leading
// "+" or "-", a space) could be read as two refs, a forced push or an option.
const BRANCH_NAME = /^(?![-+])[^\s:~^?*[\\\x00-\x20\x7f]+$/;

// ---------- arguments ----------
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const val = (name: string, dflt = "") => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : dflt;
};
const all = (name: string) => argv.flatMap((a, i) => (a === name && i + 1 < argv.length ? [argv[i + 1]] : []));
const usage = (text: string): never => {
  console.error(text);
  process.exit(2);
};
if (flag("--help") || flag("-h")) {
  const lines = readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/);
  console.log(lines.slice(1, lines.findIndex((l, i) => i > 0 && !l.startsWith("//"))).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(0);
}
// A cap that does not parse stops the run here: a typo must not turn into "no cap".
const cap = (name: string, min: number, max: number) => {
  if (!flag(name)) return null;
  const n = Number(val(name));
  if (!val(name) || !Number.isFinite(n) || n < min || n > max) usage(`${name} takes a number from ${min} to ${max}, got "${val(name)}"`);
  return n;
};
const repoUrl = val("--repo");
const branch = val("--branch");
const pluginDir = val("--plugin") ? resolve(val("--plugin")) : "";
const task = val("--task");
const tasks = task ? 1 : Number.isInteger(Number(val("--tasks", "1"))) && Number(val("--tasks", "1")) >= 1 ? Number(val("--tasks", "1")) : usage(`--tasks takes a whole number above 0, got "${val("--tasks")}"`);
const maxCost = cap("--max-cost", 0.01, 100000);
const maxMinutes = cap("--max-minutes", 0.01, 35000);
const runsDir = resolve(val("--runs", join(HERE, "..", "runs")));
const setup = all("--setup");
const resultTag = flag("--result-tag");
const verify = all("--verify");
const verifyGate = flag("--verify-gate");
// A gate that was asked for and cannot run stops the run here: a typo must not turn into "no gate".
if (verify.length !== argv.filter((a) => a === "--verify").length || verify.some((c) => !c.trim())) usage("--verify takes a command, and got none or an empty one");
if (verifyGate && !verify.length) usage("--verify-gate needs a --verify <command>: with none there is no gate to act on");
const PROFILES = ["auto", "engine", "mechanical", "docs", "fix"];
const profile = flag("--profile") ? val("--profile") : null;
// A profile that does not parse stops the run here: a typo must not turn into the loop's default.
if (profile !== null && !PROFILES.includes(profile)) usage(`--profile takes one of ${PROFILES.join(", ")}, got "${profile}"`);
const parallelLenses = flag("--parallel-lenses");
if (!repoUrl) usage("--repo <git url> is required (see --help)");
// The url and the branch are handed to git inside the sandbox as single arguments; one that starts with "-" would be read as an option.
if (repoUrl.startsWith("-") || branch.startsWith("-")) usage("--repo and --branch cannot start with a dash");
const loopScript = join(pluginDir, "workflows", "build-loop.js");
const ledgerModule = join(pluginDir, "scripts", "ledger.mjs");
for (const f of [loopScript, ledgerModule, join(pluginDir, "hooks", "guard.mjs"), join(pluginDir, ".claude-plugin", "plugin.json")])
  if (!pluginDir || !existsSync(f)) usage(`--plugin <alon-skills checkout> is required and must hold ${f.slice(pluginDir.length + 1) || "the plugin"}`);
let config: Record<string, unknown> = {};
if (val("--config")) {
  try {
    config = JSON.parse(readFileSync(resolve(val("--config")), "utf8"));
  } catch (e) {
    usage(`--config ${val("--config")} is not readable JSON: ${(e as Error).message}`);
  }
}
// Engine builds run on opus (Alon, 2026-12-15), as the plugin's engine table also says; named here, it reaches
// sessions.tsv. A flat key in the loop's "models" applies to the engine profile only, so docs, fix and mechanical keep their own tiers. --config's "build" beats it.
const loopModels: Record<string, unknown> = { build: "opus", ...(config.models && typeof config.models === "object" && !Array.isArray(config.models) ? config.models : {}) };
const noGate = flag("--no-gate");
// The profile the gate and the session log count this run as: the flag, else --config's, else the loop's default.
const runProfile = profile ?? (typeof config.profile === "string" && PROFILES.includes(config.profile) ? config.profile : "auto");

// These checks come before the gate: usage() exits at once, and that must not follow the gate's fetch (exitAfterFetch).
const hostGit = (key: string) => (spawnSync("git", ["config", key], { encoding: "utf8" }).stdout ?? "").trim();
const identity = { name: hostGit("user.name"), email: hostGit("user.email") };
if (!identity.name || !identity.email) usage("git config user.name and user.email must be set on this machine: the stages commit as the repo owner");
// The ledger has to take its stages from its caller (stageStart, stageEnd). That is read off the module's text,
// before anything is opened: a ledger from before those existed would write its run row first and fail after.
const ledgerSource = readFileSync(ledgerModule, "utf8");
if (!/\bstageStart\b/.test(ledgerSource) || !/\bstageEnd\b/.test(ledgerSource)) usage(`${ledgerModule} has no stageStart and stageEnd: this harness needs the alon-skills ledger that takes stages from its caller`);

// ---------- the usage gate ----------
// Before the ledger: a run the window has no room for writes nothing.
let windowBefore: Usage | null = null;
if (!noGate) {
  const g = await canStart(runProfile, tasks, { runsDir });
  windowBefore = g.usage;
  console.log(g.text);
  if (g.verdict === "wait") {
    console.error(`not started: the usage gate said wait. "node src/usage.ts gate" asks again; --no-gate starts without it`);
    await exitAfterFetch(3);
  }
}

// ---------- ledger and log ----------
const { openLedger } = await import(pathToFileURL(ledgerModule).href);
mkdirSync(runsDir, { recursive: true });
const ledger = openLedger(repoUrl, { driver: "harness", branch: branch || null, tasks, task: task || null, dryRun: false, maxCost, maxMinutes }, undefined, runsDir);
const sb = sandbox(`harness-${String(ledger.id).toLowerCase()}`);
const logPath = join(runsDir, `${ledger.id}.log`);
// One message, one line. Text from the sandbox ends up in these messages (a branch name, a stage's stderr, what the
// loop logged about a stage's answer), so line breaks and control characters are taken out: a stage cannot write a
// line that reads as the harness's own, or send a terminal escape. test/exit-check.mjs relies on that.
const say = (text: string) => {
  const line = `[${new Date().toISOString().slice(0, 19).replace("T", " ")}Z] ${text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")}`;
  console.log(line);
  appendFileSync(logPath, line + "\n", "utf8");
  return text;
};
const session = ledger.session(1, Date.now(), true);

// How the run ends: `ending` goes to the ledger's run-end row, `exitCode` to the shell.
class Stop extends Error {
  outcome: string;
  exitCode: number;
  constructor(outcome: string, exitCode: number, reason: string) {
    super(reason);
    this.outcome = outcome;
    this.exitCode = exitCode;
  }
}
let isDone = false;
let isSandboxUp = false;
process.on("exit", (code) => {
  if (!isDone) ledger.end({ outcome: "interrupted", exit: code, reason: "the harness exited before the run ended" });
});
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, () => {
    if (isSandboxUp) spawnSync(sb.command[0], [...sb.command.slice(1), "stop", sb.name], { stdio: "ignore", timeout: 60000 });
    const resume = resumeCommand();
    logSession("interrupted", null);
    say(`rows closed: ${rowsClosed}`);
    say(`run interrupted by ${sig}${resume ? `; the work is on ${lastPushed}; resume: ${resume}` : ""}`);
    process.exit(130);
  });

const startedAt = Date.now();
/** The run's row in <runs>/sessions.tsv. A failure to write it is a line on stderr, never the run's outcome. */
function logSession(outcome: string, after: Usage | null): void {
  const pctOf = (u: Usage | null) => (u?.source === "api" && typeof u.fiveHour === "number" ? u.fiveHour : null);
  const before = pctOf(windowBefore);
  const end = pctOf(after);
  const models = loopModels as Record<string, any>;
  const efforts = (config.efforts ?? {}) as Record<string, any>;
  const key = runProfile !== "engine" ? runProfile : null;
  const model = (key ? models[key]?.build : models.build) ?? "default";
  const effort = (key ? efforts[key]?.build : efforts.build) ?? "default";
  try {
    appendSession(sessionsPath(runsDir), {
      start: new Date(startedAt).toISOString(),
      end: new Date().toISOString(),
      run_id: String(ledger.id),
      repo: repoUrl,
      tasks: [...picked].join(",") || task || `up to ${tasks}`,
      profile: runProfile,
      build: `${model}/${effort}`,
      window_before: before === null ? "" : String(before),
      window_after: end === null ? "" : String(end),
      window_delta: before === null || end === null ? "" : String(Math.round((end - before) * 100) / 100),
      cost_usd: spent.toFixed(2),
      minutes: minutes(),
      outcome,
      resumed_from: process.env.HARNESS_RESUMED_FROM ?? "",
    });
  } catch (e) {
    console.error(`the session row could not be written to ${sessionsPath(runsDir)}: ${(e as Error).message}`);
  }
}
const deadline = maxMinutes === null ? null : startedAt + maxMinutes * 60000;
const minutes = () => ((Date.now() - startedAt) / 60000).toFixed(1);
let spent = 0; // dollars claude reported for the stages of this run
let turns = 0;
let stageCount = 0;

/** A command inside the sandbox that has to work: its failure ends the run as a setup failure. */
async function must(what: string, argv: string[], cwd?: string): Promise<ExecResult> {
  const r = await sb.exec(cwd ? ["bash", "-lc", `cd "$1" && shift && exec "$@"`, "bash", cwd, ...argv] : argv, { timeoutMs: 600000 });
  if (r.code !== 0) throw new Stop("failed", 2, `${what} failed in the sandbox (exit ${r.code}): ${(r.err || r.out).trim().split("\n").slice(-3).join(" | ")}`);
  return r;
}

// ---------- the plugin and the stage runner inside the sandbox ----------
const COPIES = [[join(pluginDir, ".claude-plugin"), `${VM.plugin}/.claude-plugin`], [join(pluginDir, "hooks"), `${VM.plugin}/hooks`], [join(pluginDir, "scripts"), `${VM.plugin}/scripts`], [join(HERE, "..", "vm"), VM.tools]];
let running = 0; // stages in flight
let isCopyFresh = false; // no stage has started since the last copy
let copying: Promise<void> | null = null;

/** Puts this machine's copy of the plugin's hooks, the stage settings and the stage runner in the sandbox, over emptied folders. */
async function copyIn(): Promise<void> {
  await must("emptying the plugin and runner folders", ["bash", "-c", `sudo rm -rf "$1" "$2" && mkdir -p "$1"`, "bash", VM.plugin, VM.tools]);
  for (const [from, to] of COPIES) {
    const r = await sb.copyIn(from, to);
    if (r.code !== 0) throw new Stop("failed", 2, `copying ${from} into the sandbox failed (exit ${r.code}): ${(r.err || r.out).trim().slice(-200)}`);
  }
  isCopyFresh = true;
}

/**
 * Before a stage starts: the files are copied in again, so the stage does not run on a guard hook, settings or a
 * runner that an earlier stage changed. They are never replaced under a stage that is running: stages side by side
 * wait for one copy, made before the first of them, and a stage that starts while others run uses the files as
 * they are. This keeps a careless stage from switching the guard off for the next one. It is not a security
 * boundary: a stage has root in the sandbox.
 */
function freshCopy(): Promise<void> | undefined {
  if (copying) return copying;
  if (isCopyFresh || running > 0) return undefined;
  copying = copyIn().finally(() => (copying = null));
  return copying;
}

// ---------- one stage: one claude -p process ----------
const lastJson = (text: string): Record<string, unknown> | null => {
  for (const candidate of [text, text.match(/\{[\s\S]*\}\s*$/)?.[0] ?? ""]) {
    try {
      const doc = JSON.parse(candidate);
      if (doc && typeof doc === "object") return doc;
    } catch {}
  }
  return null;
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// The first stage that throws ends the run. Stages that ran side by side with it are still out there, and the loop
// script may ask for another (its retry of a stage that came back empty) while the sandbox is being stopped. Once
// this is set no stage starts, and one that comes back is not logged, counted or handed to the loop.
let isRunOver = false;
const over = (label: string) => new Stop("failed", 1, `${label}: the run had already ended`);

async function runStage(prompt: string, o: StageOptions, share: number): Promise<unknown> {
  if (isRunOver) throw over(o.label);
  try {
    const { result, ok } = await oneStage(prompt, o, share);
    const r = (result && typeof result === "object" ? result : {}) as { taskId?: unknown };
    if (String(o.label).split(":")[0] === "plan" && typeof r.taskId === "string") picked.add((pickedTask = r.taskId));
    // A row's close that came back ok: what the watchdog takes off --tasks when it finishes a cut run (SoT PS10).
    if (ok && /^close:(?!batch$)/.test(String(o.label)) && (result as { ok?: unknown } | null)?.ok === true) rowsClosed += 1;
    if (verify.length) await gateAfter(o.label, result);
    // --verify-gate: no push before the end gate has had its say (SoT PI2, 7.5).
    if (ok && !resultTag && !verifyGate) await pushAfter(o.label);
    return result;
  } catch (e) {
    isRunOver = true;
    throw e;
  }
}

/** The stage's result for the loop, and whether its ledger row reads ok (what a push after it waits for). */
async function oneStage(prompt: string, o: StageOptions, share: number): Promise<{ result: unknown; ok: boolean }> {
  const stage = String(o.label).split(":")[0];
  // Whole cents, rounded down; the small term keeps 0.2 from becoming 0.19 through float error.
  const left = maxCost === null ? null : Math.floor(((maxCost - spent) / share) * 100 + 1e-6) / 100;
  if (left !== null && left < 0.01) throw new Stop("cap:max-cost", 4, `stopped: --max-cost $${maxCost} reached ($${spent.toFixed(2)} reported over ${stageCount} stage(s)); ${o.label} not started`);
  if (deadline !== null && Date.now() >= deadline) throw new Stop("cap:max-minutes", 4, `stopped: --max-minutes ${maxMinutes} reached (${minutes()} min elapsed); ${o.label} not started`);
  await freshCopy();
  if (isRunOver) throw over(o.label);
  const key = `s${++stageCount}`;
  session.stageStart({ key, label: o.label, phase: o.phase });
  say(`  > ${o.phase}: ${o.label} (${o.model}, ${o.effort}${left !== null ? `, budget $${left.toFixed(2)}` : ""})`);

  const args = ["-p", "--model", o.model, "--effort", o.effort, "--output-format", "json", "--json-schema", JSON.stringify(o.schema), "--plugin-dir", VM.plugin, "--settings", `${VM.tools}/stage-settings.json`];
  if (left !== null) args.push("--max-budget-usd", left.toFixed(2));
  const timeoutMs = deadline === null ? STAGE_LIMIT_MIN * 60000 : Math.max(1000, deadline - Date.now());
  const input = { label: o.label, cwd: VM.repo, args, prompt, env: { ALON_SKILLS_GUARD: "1", ALON_SKILLS_STAGE: stage }, timeoutMs };
  // The runner inside stops claude at timeoutMs; the host waits a little longer before it gives up on the runner.
  running += 1;
  isCopyFresh = false;
  const r = await sb.exec(["node", `${VM.tools}/run-stage.mjs`], { stdin: JSON.stringify(input), timeoutMs: timeoutMs + 20000 }).finally(() => (running -= 1));
  if (isRunOver) throw over(o.label);

  const doc = lastJson(r.out);
  const usage = (doc?.usage ?? {}) as Record<string, unknown>;
  // A cost is a finite number of 0 or more. Anything else is "no cost reported": it must not lower what the run
  // has spent, which would raise the next stage's budget.
  const usd = typeof doc?.total_cost_usd === "number" && Number.isFinite(doc.total_cost_usd) && doc.total_cost_usd >= 0 ? doc.total_cost_usd : null;
  if (usd !== null) spent += usd;
  turns += num(doc?.num_turns);
  const facts = {
    alias: o.model,
    model: Object.keys((doc?.modelUsage ?? {}) as object).join(", ") || null,
    effort: o.effort,
    usd,
    turns: typeof doc?.num_turns === "number" ? doc.num_turns : null,
    tokens: doc?.usage ? { input: num(usage.input_tokens), output: num(usage.output_tokens), cacheRead: num(usage.cache_read_input_tokens), cacheWrite: num(usage.cache_creation_input_tokens) } : null,
  };
  const cost = usd === null ? "no cost reported" : `$${usd.toFixed(2)}`;
  const died = (why: string) => {
    session.stageEnd(key, { ...facts, died: true });
    say(`  < ${o.phase}: ${o.label} -> (no result: ${why}; ${cost})`);
  };

  if ((r.timedOut || r.code === 124) && deadline === null) {
    died(`stopped after ${STAGE_LIMIT_MIN} min`);
    throw new Stop("failed", 1, `${o.label} failed: it ran past the ${STAGE_LIMIT_MIN} min a stage gets when the run has no --max-minutes, and was stopped`);
  }
  if (r.timedOut || r.code === 124) {
    died("stopped by --max-minutes");
    throw new Stop("cap:max-minutes", 4, `stopped: --max-minutes ${maxMinutes} reached during ${o.label} (${minutes()} min elapsed); the stage was stopped`);
  }
  // Measured on CLI 2.1.328: past its budget claude exits 1 with subtype "error_max_budget_usd". The budget was
  // the stage's share of what was left, so this is the run's cap only when under a cent of --max-cost is left.
  // A lens that used up its quarter while the run has more has died, and the loop decides what that means.
  if (doc?.subtype === "error_max_budget_usd") {
    if (maxCost !== null && Math.floor((maxCost - spent) * 100 + 1e-6) < 1) {
      died("stopped by its budget");
      throw new Stop("cap:max-cost", 4, `stopped: --max-cost $${maxCost} reached during ${o.label} ($${spent.toFixed(2)} reported in this run)`);
    }
    died("stopped by its share of the budget");
    return { result: null, ok: false };
  }
  const text = typeof doc?.result === "string" ? doc.result : "";
  if (doc?.api_error_status === 429 || (doc?.subtype !== "success" && /you've hit your (?:[\w']+ ){0,4}limit|usage limit reached|rate limit|\b429\b/i.test(text || r.err))) {
    died("usage or rate limit");
    throw new Stop("limit", 1, `usage or rate limit hit during ${o.label}: ${(text || r.err).trim().slice(0, 160)}`);
  }
  if (doc === null) {
    // No result document at all: claude did not start, the runner could not read its input, or sbx itself failed.
    // The loop would take that for a stage that returned nothing and carry on to a close and a push, so the run
    // ends here instead.
    died(`no result document, exit ${r.code}`);
    throw new Stop("failed", 1, `${o.label} failed: its process ended with exit ${r.code} and no result document: ${(r.err || r.out).trim().split("\n").slice(-2).join(" | ").slice(0, 200)}`);
  }
  // A result is what a stage process that exited 0 reported as a success.
  const result = r.code === 0 && doc.subtype === "success" && doc.structured_output && typeof doc.structured_output === "object" ? doc.structured_output : null;
  if (result === null) {
    // claude ran and said so, without a result. The loop decides what that means: it retries a read-only stage
    // once and closes the row.
    died(r.code !== 0 && doc.subtype === "success" ? `its process exited ${r.code} after claude reported success` : `claude ended with subtype ${String(doc.subtype)} and no structured output`);
    return { result: null, ok: false };
  }
  const row = session.stageEnd(key, { ...facts, result });
  say(`  < ${o.phase}: ${o.label} -> ${row?.outcome ?? "?"} (${cost}, ${facts.turns ?? "?"} turns)`);
  return { result, ok: row?.outcome === "ok" };
}

// ---------- the gate: the owner's --verify commands, run by the harness (SOURCE_OF_TRUTH.md 7.5) ----------
// No model runs and no stage is told. The exit codes are the truth for what the stages claimed about tests and
// lint. A gate only records: nothing in it ends the run, and only --verify-gate, at the push, acts on one.
const GATE_LIMIT_MS = 5 * 60000; // one command (ARCHITECTURE_ROADMAP.md 11.5)
// Each command is wrapped so that it answers for itself: the wrapper's last line names the exit code. sbx exec
// passes a command's exit code on, and what it ends with when sbx itself fails is not on record, so a code that
// comes without this line is not taken for the command's.
const GATE_WRAPPER = `bash -lc "$1"; code=$?; printf '\\nharness-gate-exit %s\\n' "$code"; exit "$code"`;
type GateEntry = { command: string; exit: number | null; timedOut: boolean; ms: number };
type GateResult = { ok: boolean; moment: string; head: string | null; commands: GateEntry[]; diff: { files: number; lines: number } | null };
let clonedAt = ""; // the commit the run cloned at: where a gate's diff starts
let pickedTask = ""; // the row the planner picked last
let rowsClosed = 0; // close stages of a row that came back ok; printed as "rows closed: <n>" for the watchdog
const picked = new Set<string>(); // every row a planner picked in this run, for the session log
let gateCount = 0;

/** " 3 files changed, 4 insertions(+), 1 deletion(-)" as { files: 3, lines: 5 }; no change prints nothing. */
function shortstat(text: string): { files: number; lines: number } {
  const n = (re: RegExp) => Number(re.exec(text)?.[1] ?? 0);
  return { files: n(/(\d+) files? changed/), lines: n(/(\d+) insertions?\(\+\)/) + n(/(\d+) deletions?\(-\)/) };
}

async function gate(taskId: string, moment: string): Promise<GateResult> {
  const label = ["gate", taskId, moment].filter(Boolean).join(":");
  const key = `g${++gateCount}`; // not a stage: the run's count of stages is of claude processes
  session.stageStart({ key, label, phase: "Gate" });
  say(`  > Gate: ${label} (${verify.length} command(s), ${GATE_LIMIT_MS / 60000} min each)`);
  // The runner is copied in again first, like before a stage, so a command is not run by one a stage changed.
  try {
    await freshCopy();
  } catch (e) {
    say(`  . ${label}: ${(e as Error).message}`);
  }
  const commands: GateEntry[] = [];
  for (const command of verify) {
    const t0 = Date.now();
    const input = { label, cwd: VM.repo, command: ["bash", "-c", GATE_WRAPPER, "gate", command], args: [], prompt: "", timeoutMs: GATE_LIMIT_MS };
    const r = await sb.exec(["node", `${VM.tools}/run-stage.mjs`], { stdin: JSON.stringify(input), timeoutMs: GATE_LIMIT_MS + 20000 });
    const said = /\nharness-gate-exit (\d+)\s*$/.exec(r.out)?.[1];
    const isStopped = !r.timedOut && r.code === 124 && /^run-stage: stopped after /m.test(r.err); // by the runner, at the limit
    const hasExit = !r.timedOut && said !== undefined && Number(said) === r.code;
    commands.push({ command, exit: hasExit ? r.code : isStopped ? 124 : null, timedOut: r.timedOut || isStopped, ms: Date.now() - t0 });
  }
  // The commands ran code the stages wrote, so the next stage gets its own copy of the runner and the guard.
  isCopyFresh = false;
  const head = await sb.exec(["git", "-C", VM.repo, "rev-parse", "HEAD"], { timeoutMs: 60000 });
  const diff = await sb.exec(["git", "-C", VM.repo, "diff", "--shortstat", `${clonedAt}..HEAD`], { timeoutMs: 60000 });
  const result: GateResult = {
    ok: commands.every((c) => c.exit === 0),
    moment,
    head: head.code === 0 ? head.out.trim().split("\n").pop() || null : null,
    commands,
    diff: diff.code === 0 ? shortstat(diff.out) : null,
  };
  // No model ran: the cost, the turns and the tokens are 0, not unknown, so the run's totals are not marked short.
  const row = session.stageEnd(key, { usd: 0, turns: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, result });
  const read = (c: GateEntry) => (c.exit === null ? (c.timedOut ? "no answer by its limit" : "no exit code") : c.timedOut ? "stopped at its limit" : `exit ${c.exit}`);
  say(`  < Gate: ${label} -> ${row?.outcome ?? "?"} (${commands.map((c) => `${c.command}: ${read(c)}`).join("; ")})`);
  return result;
}

/**
 * The gates that follow a stage: a build that returned ok (and did not hand its row to the engine profile), and a
 * fix that came back, with a result or without one. The batch fix (fix:batch:r1) fixes several rows: its gate names
 * no row, gate:batch-fix1.
 */
async function gateAfter(label: string, result: unknown): Promise<void> {
  const [stage, taskId = "", round = ""] = String(label).split(":");
  const r = (result && typeof result === "object" ? result : {}) as { ok?: unknown; escalate?: unknown };
  const n = /^r(\d+)$/.exec(round)?.[1] ?? "";
  if (stage === "build" && r.ok === true && r.escalate !== true) await gate(taskId, "build");
  else if (stage === "fix") await (taskId === "batch" ? gate("", `batch-fix${n}`) : gate(taskId, `fix${n}`));
}

// ---------- pushes ----------
let lastPushed = ""; // the branch a push from this run last reached the remote with: where a resumed run starts
let pushing: Promise<unknown> = Promise.resolve(); // pushes after stages side by side go one at a time

/**
 * The one push to a branch: the url and both sides of the refspec spelled out, never forced, never a protected
 * branch or a name that is not one ref. Returns why nothing was pushed, or "" once git took it.
 */
async function pushBranch(current: string): Promise<{ skipped: string; result: ExecResult | null }> {
  if (!current || PROTECTED.has(current)) return { skipped: `the loop left ${current ? `"${current}"` : "no branch"} checked out, and the harness pushes a task branch only`, result: null };
  if (!BRANCH_NAME.test(current)) return { skipped: `the sandbox named a branch that is not a branch name (${JSON.stringify(current)})`, result: null };
  const result = await sb.exec(["git", "-C", VM.repo, "push", "--quiet", repoUrl, `refs/heads/${current}:refs/heads/${current}`], { timeoutMs: 600000 });
  if (result.code === 0) lastPushed = current;
  return { skipped: "", result };
}

/** After a stage whose row is ok: push what the loop has, so a run cut later can be resumed. Never ends the run. */
function pushAfter(label: string): Promise<unknown> {
  pushing = pushing.then(async () => {
    if (isRunOver) return;
    const shown = await sb.exec(["git", "-C", VM.repo, "branch", "--show-current"], { timeoutMs: 60000 });
    const current = shown.code === 0 ? (shown.out.trim().split("\n").pop() ?? "") : "";
    if (!current || PROTECTED.has(current)) return; // no row's branch yet, or the planner left main checked out
    if (isRunOver) return; // the run ended while the branch was being read
    const { skipped, result } = await pushBranch(current);
    if (skipped) say(`  ^ no push after ${label}: ${skipped}`);
    else if (result && result.code !== 0) say(`  ^ push after ${label} failed (exit ${result.code}), the run goes on: ${(result.err || result.out).trim().split("\n").slice(-2).join(" | ").slice(0, 200)}`);
    else say(`  ^ push after ${label}: ${current} sent to ${repoUrl}`);
  }).catch((e) => say(`  ^ push after ${label} failed, the run goes on: ${(e as Error).message}`));
  return pushing;
}

/** These arguments with the branch and the row a new run resumes from; "" when no branch was pushed. */
function resumeCommand(): string {
  if (!lastPushed) return "";
  const kept = argv.filter((a, i) => !["--branch", "--task", "--tasks"].includes(a) && !["--branch", "--task", "--tasks"].includes(argv[i - 1]));
  const id = pickedTask || task;
  const script = relative(process.cwd(), process.argv[1]) || process.argv[1];
  return ["node", script, ...kept, "--branch", lastPushed, ...(id ? ["--task", id] : [])].map((a) => quoteArg(a)).join(" ");
}

// ---------- the run ----------
let ending = { outcome: "done", reason: "" };
let exitCode = 0;
let sessionOutcome = "done"; // done | limit | cap | failed, for the session log
let isLoopOver = false;
const caps = [maxCost !== null ? `$${maxCost}` : "", maxMinutes !== null ? `${maxMinutes} min` : ""].filter(Boolean).join(", ");
say(`harness run ${ledger.id}: ${repoUrl}${branch ? ` (${branch})` : ""}, ${task ? `task ${task}` : `up to ${tasks} task(s)`}${caps ? `, caps ${caps}` : ""}${profile ? `, profile ${profile}` : ""}, ${parallelLenses ? "lenses side by side" : "one stage at a time"}, sandbox ${sb.name}`);
try {
  const launchDir = mkdtempSync(join(tmpdir(), "harness-run-"));
  const created = await sb.create(launchDir);
  if (created.code !== 0)
    throw new Stop("failed", 2, `sbx create ${created.timedOut ? `did not return in ${LIMITS.createMs / 60000} min` : `failed (exit ${created.code})`}: ${(created.err || created.out).trim().split("\n").slice(-2).join(" | ")}; a sandbox named ${sb.name} may exist all the same: "sbx rm ${sb.name}" removes it`);
  isSandboxUp = true;
  // What sbx itself says this sandbox can see of the host. Nothing is run in it or copied into it unless that is
  // no workspace and no host mount, in the words sbx v0.55.0 uses for them.
  const inspected = await sb.inspect();
  const mounts = inspected.out.split(/\r?\n/).filter((l) => /^\s*(Workspace|Configured host mounts|Clone source):/.test(l)).map((l) => l.trim().replace(/\s+/g, " "));
  if (inspected.code !== 0 || !mounts.includes("Workspace: -") || !mounts.includes("Configured host mounts: none"))
    throw new Stop("failed", 2, `the sandbox is not cut off from this machine: sbx inspect ${inspected.code !== 0 ? `failed (exit ${inspected.code})` : mounts.length ? `says "${mounts.join("; ")}"` : "says nothing about its mounts"}, and the harness runs stages only where it says "Workspace: -" and "Configured host mounts: none"`);
  say(`sandbox created: ${mounts.join("; ")}`);
  await must("installing node", ["bash", "-lc", NODE_SETUP]);
  await copyIn();
  await must("git clone", ["git", "clone", "--quiet", ...(resultTag ? ["--single-branch", "--no-tags"] : []), ...(branch ? ["--branch", branch] : []), "--", repoUrl, VM.repo]);
  // The remote's default branch, read before any stage has run: it is never pushed, whatever it is called.
  if (resultTag) {
    // A clone of one branch has no refs/remotes/origin/HEAD when --branch is given (measured 2026-12-10, git 2.55.0:
    // ARCHITECTURE_ROADMAP.md 9.4, U4), so the remote is asked. Its answer names the branch on a "ref:" line; a
    // remote whose HEAD names none still exits 0, and then no stage is started.
    const listed = (await must("reading the remote's default branch", ["git", "ls-remote", "--symref", "--", repoUrl, "HEAD"])).out;
    const named = /^ref: refs\/heads\/(\S+)\s+HEAD\s*$/m.exec(listed)?.[1];
    if (!named) throw new Stop("failed", 2, `the remote names no default branch: git ls-remote --symref printed no "ref: refs/heads/<name>" line for HEAD, and no stage is started without knowing the branch that is never pushed`);
    PROTECTED.add(named);
  } else {
    const defaultRef = (await must("reading the remote's default branch", ["git", "-C", VM.repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).out.trim().split("\n").pop() ?? "";
    PROTECTED.add(defaultRef.replace(/^origin\//, ""));
  }
  await must("setting the git identity", ["git", "-C", VM.repo, "config", "user.name", identity.name]);
  await must("setting the git identity", ["git", "-C", VM.repo, "config", "user.email", identity.email]);
  for (const command of setup) await must(`--setup "${command}"`, ["bash", "-lc", command], VM.repo);
  const head = (await must("git rev-parse", ["git", "-C", VM.repo, "rev-parse", "--short", "HEAD"])).out.trim().split("\n").pop();
  clonedAt = head ?? "";
  say(`sandbox ready: cloned at ${head}`);

  // pluginRoot and pushEachStage come last: the plugin's place in the sandbox, and the harness, not a stage, pushes.
  const loopArgs = { ...config, models: loopModels, ...(task ? { task, maxTasks: 1 } : { maxTasks: tasks }), ...(profile ? { profile } : {}), pluginRoot: VM.plugin, pushEachStage: false };
  const result = await runLoop(loopScript, loopArgs, runStage, (text) => say(`  . ${text}`), { serial: !parallelLenses });
  isLoopOver = true;
  say(`loop ended: ${result.stoppedBecause}`);
  say(`the folder sbx was launched from holds ${readdirSync(launchDir).length} file(s)`);
  // The gate on what is about to leave the sandbox. It runs whatever the loop built, and its label names the row
  // the planner picked last, or the --task the run was given; with neither it is "gate:end".
  const endGate = verify.length ? await gate(pickedTask || task, "end") : null;

  // The loop reports a row whose close stage failed as closed: false and may still end with "reached maxTasks".
  // The TODO row and the handoff then do not say what this run did, so the work stays in the sandbox.
  const unclosed = (Array.isArray(result.tasks) ? result.tasks : []).flatMap((t) => (t && typeof t === "object" && (t as { closed?: unknown }).closed === false ? [String((t as { taskId?: unknown }).taskId)] : []));
  if (unclosed.length) throw new Stop("failed", 1, `nothing pushed: the close stage failed on ${unclosed.join(", ")}, so the TODO row and the handoff do not record this run`);
  // --verify-gate: this is ahead of both pushes below, the tag and the branch, so neither is reached.
  if (verifyGate && !endGate?.ok)
    throw new Stop("failed", 1, `nothing pushed: --verify-gate is set and the gate after the loop is not ok (${(endGate?.commands ?? []).filter((c) => c.exit !== 0).map((c) => `${c.command}: ${c.exit === null ? "no exit code" : `exit ${c.exit}`}`).join("; ")})`);

  await pushing; // a push after the last stage is done before the one at the end
  const current = (await must("git branch --show-current", ["git", "-C", VM.repo, "branch", "--show-current"])).out.trim().split("\n").pop() ?? "";
  if (!current || PROTECTED.has(current)) say(`nothing pushed: the loop left ${current ? `"${current}"` : "no branch"} checked out, and the harness pushes a task branch only`);
  else if (!BRANCH_NAME.test(current)) throw new Stop("failed", 2, `nothing pushed: the sandbox named a branch that is not a branch name (${JSON.stringify(current)})`);
  else if (resultTag) {
    // The run id is unique by start time and pid, so the tag is new. Should it exist all the same, git turns the
    // push down (measured, Roadmap 9.4): the result that is there stays.
    const tag = `eval-${ledger.id}`;
    await must(`git push of ${current} to the tag ${tag}`, ["git", "-C", VM.repo, "push", "--quiet", repoUrl, `refs/heads/${current}:refs/tags/${tag}`]);
    const tip = (await must("git rev-parse", ["git", "-C", VM.repo, "rev-parse", "--short", "HEAD"])).out.trim().split("\n").pop();
    // Not the words of a branch push: test/exit-facts.mjs reads "pushed <branch> at <tip> to" as one.
    say(`pushed tag ${tag} at ${tip} to ${repoUrl}, from ${current}`);
  } else {
    const { result: pushed } = await pushBranch(current);
    if (!pushed || pushed.code !== 0) throw new Stop("failed", 2, `git push of ${current} failed in the sandbox (exit ${pushed?.code}): ${(pushed?.err || pushed?.out || "").trim().split("\n").slice(-3).join(" | ")}`);
    const tip = (await must("git rev-parse", ["git", "-C", VM.repo, "rev-parse", "--short", "HEAD"])).out.trim().split("\n").pop();
    say(`pushed ${current} at ${tip} to ${repoUrl}`);
  }
  const isBuilt = /^reached maxTasks/.test(result.stoppedBecause);
  session.close({ outcome: isBuilt ? "ok" : "stopped", reason: result.stoppedBecause, turns });
  ending = { outcome: "done", reason: result.stoppedBecause };
} catch (e) {
  const stop = e instanceof Stop ? e : new Stop("failed", 1, `the harness failed: ${(e as Error).stack ?? e}`);
  isRunOver = true;
  say(stop.message);
  // A push that failed after the loop ended is a failed run, but the loop's own outcome is the session's.
  session.close({ outcome: isLoopOver ? "failed" : stop.outcome, reason: stop.message, turns });
  ending = { outcome: stop.outcome === "limit" ? "failed" : stop.outcome, reason: stop.message };
  exitCode = stop.exitCode;
  sessionOutcome = stop.outcome === "limit" ? "limit" : stop.outcome.startsWith("cap") ? "cap" : "failed";
}

if (isSandboxUp) {
  if (exitCode === 0) {
    const r = await sb.remove();
    say(r.code === 0 ? `sandbox ${sb.name} removed` : `sandbox ${sb.name} could not be removed (exit ${r.code}); remove it with "sbx rm ${sb.name}"`);
  } else {
    await pushing; // a push after a stage that is already under way ends before the sandbox is stopped
    await sb.stop();
    say(`sandbox ${sb.name} stopped, not removed: ${lastPushed ? `${lastPushed} was pushed after a stage, and anything later is only in it` : "nothing was pushed, so what the stages left is still in it"}. Look with "sbx exec ${sb.name} git -C ${VM.repo} status", then "sbx rm ${sb.name}"`);
  }
}
const end = ledger.end({ ...ending, exit: exitCode });
isDone = true;
logSession(sessionOutcome, noGate ? null : await probe());
// A run that did not end well, but pushed a branch after a stage, says where its work is and how to carry on.
const resume = exitCode !== 0 ? resumeCommand() : "";
say(`rows closed: ${rowsClosed}`);
say(`run finished: ${ending.outcome}, $${spent.toFixed(2)} reported over ${stageCount} stage(s), ${minutes()} min; ledger ${ledger.path}${resume ? `; the work is on ${lastPushed}; resume: ${resume}` : ""}`);
if (end === null) console.error("the ledger's run-end row was already written");
await exitAfterFetch(exitCode);
