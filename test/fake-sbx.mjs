#!/usr/bin/env node
// A stand-in for `sbx` in the tests: no sandbox, no claude, no network. It records every call as one JSON line in
// FAKE_SBX_LOG and answers the way a sandbox would for the commands the harness sends:
//   create / cp / stop / rm       exit 0, at once (or the scenario's <verb>Exit, after its <verb>SleepMs)
//   inspect                       a sandbox with no workspace and no host mount (or the scenario's `inspect` text)
//   exec ... git ...              canned answers: a commit hash, the branch and the default branch the scenario
//                                 names, exit 0. `git ls-remote --symref` answers as git does, a "ref:" line and a
//                                 commit line for HEAD (or the scenario's `lsRemote` text)
//   exec ... node .../run-stage.mjs   reads the stage document on stdin and prints the result document that
//                                 `claude -p --output-format json` would, taken from the scenario
//   exec ... node .../run-stage.mjs, with a `command` in the document: a --verify command of the gate. It is not
//                                 run. The answer is the line the gate's wrapper prints last, "harness-gate-exit
//                                 <code>", and that exit code: 0, or what the scenario's `verify` says
// FAKE_SBX_SCENARIO is a JSON file: { cost, branch, defaultBranch, timeline, stages: { "<stage>" | "refute:<lens>": { ... } } }. A stage
// entry can set result, cost, subtype, text, exit, sleepMs, noStructured, waitFor, and `then` (the entry for the
// next call of that stage). A stage with no entry gets a passing result.
// For the gate: verify: { "<command>": { exit, stopped, silent, then } }. `stopped`: the runner stopped the command
// at its limit (its stderr line, exit 124, no last line). `silent`: sbx ended with `exit` (default 1) and the
// command never answered. shortstat: what `git diff --shortstat` prints; diffExit: its exit code.
// For the scorer (src/score.ts): exec: [{ match, out, exit }] answers any other command whose line fits the pattern
// `match`, ahead of the canned git answers. The scorer's checker, test and lint commands go through run-stage.mjs
// like a gate's, so `verify` answers them.

import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const [verb, ...rest] = process.argv.slice(2);
const scenarioPath = process.env.FAKE_SBX_SCENARIO;
const scenario = scenarioPath && existsSync(scenarioPath) ? JSON.parse(readFileSync(scenarioPath, "utf8")) : {};
let stdin = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) stdin += chunk;
const record = (extra = {}) => appendFileSync(process.env.FAKE_SBX_LOG, JSON.stringify({ verb, argv: rest, cwd: process.cwd(), ...extra }) + "\n");

if (verb !== "exec") {
  record(verb === "create" ? { cwdEntries: readdirSync(process.cwd()) } : {});
  if (scenario[`${verb}SleepMs`]) await sleep(scenario[`${verb}SleepMs`]);
  // The three fields the harness reads, with the values the log of the 2026-12-08 run kept (sbx v0.55.0). The
  // spacing after the colon is made up: the harness collapses it.
  if (verb === "inspect") console.log(scenario.inspect ?? "Workspace:               -\nClone source:            -\nConfigured host mounts:  none");
  process.exit(scenario[`${verb}Exit`] ?? 0);
}

// exec --no-progress -i <name> <command...>
const command = rest.slice(rest.indexOf("-i") + 2);
if (!(command[0] === "node" && /run-stage\.mjs$/.test(command[1] ?? ""))) {
  record({ command });
  const line = command.join(" ");
  // The scenario's own answers come first: exec: [{ match, out, exit }], the first whose pattern fits the command line.
  for (const e of scenario.exec ?? []) {
    if (!new RegExp(e.match).test(line)) continue;
    if (e.out !== undefined) console.log(e.out);
    process.exit(e.exit ?? 0);
  }
  if (/ rev-parse /.test(line)) console.log("0b89a32");
  else if (/ branch --show-current/.test(line)) console.log(scenario.branch ?? "feature/slug");
  else if (/ symbolic-ref /.test(line)) console.log(`origin/${scenario.defaultBranch ?? "main"}`);
  else if (/ ls-remote /.test(line)) console.log(scenario.lsRemote ?? `ref: refs/heads/${scenario.defaultBranch ?? "main"}\tHEAD\n0b89a32a42e03a1a601349000e1931d8c9c651c3\tHEAD`);
  else if (/ push /.test(line)) process.exit(scenario.pushExit ?? 0);
  else if (/ diff --shortstat /.test(line)) {
    console.log(scenario.shortstat ?? " 3 files changed, 4 insertions(+), 1 deletion(-)");
    process.exit(scenario.diffExit ?? 0);
  }
  process.exit(0);
}

const doc = JSON.parse(stdin);
// `then` chains: the nth call of a stage, or of a --verify command, takes the nth entry, and the last one repeats.
// The count of earlier calls is the size of a file this call appends one byte to: lenses run side by side, and
// they must not rewrite one shared file.
const nth = (first, name) => {
  let entry = first ?? {};
  const countFile = `${scenarioPath}.${name.replace(/[^a-z]/g, "-")}.calls`;
  const earlier = scenarioPath && existsSync(countFile) ? readFileSync(countFile).length : 0;
  if (scenarioPath) appendFileSync(countFile, ".");
  for (let i = 0; i < earlier && entry.then; i++) entry = entry.then;
  return entry;
};

if (Array.isArray(doc.command)) {
  // A --verify command: ["bash", "-c", <the wrapper>, "gate", <the command>].
  const verify = doc.command.at(-1);
  record({ command, gate: doc.label, verify, runner: doc });
  const entry = nth(scenario.verify?.[verify], `verify-${verify}`);
  if (entry.stopped) {
    console.error(`run-stage: stopped after ${doc.timeoutMs} ms`);
    process.exit(124);
  }
  if (entry.silent) process.exit(entry.exit ?? 1);
  process.stdout.write(`what the command printed\nharness-gate-exit ${entry.exit ?? 0}\n`);
  process.exit(entry.exit ?? 0);
}

const stage = doc.env?.ALON_SKILLS_STAGE;
const key = stage === "refute" ? `refute:${String(doc.label).split(":")[1]}` : stage;
record({ command, stage: key, doc, t: Date.now() });
// timeline: true in the scenario adds a "stage-end" line when the stage's process ends, so a test can read which
// stages ran at the same time. exitStage is every way out of a stage below.
const exitStage = (code) => {
  if (scenario.timeline) appendFileSync(process.env.FAKE_SBX_LOG, JSON.stringify({ verb: "stage-end", stage: key, label: doc.label, t: Date.now() }) + "\n");
  process.exit(code);
};

const PASS = {
  plan: { taskId: "1.2", taskRow: "| 1.2 | Fix slugify | SoT 2 | [ ] | feature/slug |", branch: "feature/slug", baseCommit: "0b89a32", docsToRead: [], leftForThisTask: [], commands: { test: "npm test", lint: "npm run lint" }, resuming: false, stopReason: null, staleBlocked: null },
  scout: { files: [], tests: ["test/slug.test.js"], docSections: [] },
  spec: { specPath: ".claude/scratch/build-loop/1.2/spec.md", docsChanged: [], unverifiedApis: [], verifyCommands: ["npm test"], stopReason: null },
  build: { ok: true, commits: ["133fea3"], testsPassed: true, lintPassed: true, deviations: [], blockedReason: null },
  measure: { filesChanged: 3, linesChanged: 5, docsOnly: false, touchesTrustBoundary: false },
  refute: { verdict: "pass", testsRan: true, baseCheck: "fails-on-base", blocking: [], advisory: [] },
  fix: { fixed: ["src/slug.js:3"], notFixed: [], commits: ["5a1c0de"] },
  close: { ok: true, commit: "283c36c" },
};
const entry = nth(scenario.stages?.[key] ?? scenario.stages?.[stage], key);

// waitFor: ["<stage>" | "<verb>", ...] holds the answer until each name has a line in the log (a stage call's
// `stage`, else the `verb`), so a test orders events by what was recorded, not by how fast processes start.
// Gives up after 60 s and answers anyway; the test's own assertions then say what went wrong.
for (const until = Date.now() + 60000; entry.waitFor && Date.now() < until; await sleep(10)) {
  // A line another process is still appending does not parse yet; it is read on a later turn.
  const seen = new Set(readFileSync(process.env.FAKE_SBX_LOG, "utf8").split("\n").flatMap((l) => { try { const c = JSON.parse(l); return [c.stage ?? c.verb]; } catch { return []; } }));
  if (entry.waitFor.every((name) => seen.has(name))) break;
}

if (entry.sleepMs) {
  // Like the real runner: past timeoutMs the stage is stopped and the exit code is 124.
  const isCut = typeof doc.timeoutMs === "number" && doc.timeoutMs < entry.sleepMs;
  await sleep(isCut ? doc.timeoutMs : entry.sleepMs);
  if (isCut) exitStage(124);
}
if (entry.garbage) {
  console.log(entry.garbage);
  exitStage(entry.exit ?? 1);
}
const result = entry.result ?? PASS[stage] ?? {};
const subtype = entry.subtype ?? "success";
const model = doc.args[doc.args.indexOf("--model") + 1];
console.log(
  JSON.stringify({
    type: "result",
    subtype,
    is_error: subtype !== "success",
    total_cost_usd: entry.cost ?? scenario.cost ?? 0.01,
    num_turns: 3,
    session_id: "fake",
    result: entry.text ?? JSON.stringify(result),
    ...(subtype === "success" && !entry.noStructured ? { structured_output: result } : {}),
    usage: { input_tokens: 1, output_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 50 },
    modelUsage: { [`claude-${model}-5-5`]: {} },
  }),
);
exitStage(entry.exit ?? (subtype === "success" ? 0 : 1));
