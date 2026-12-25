#!/usr/bin/env node
// The Phase 4 exit check (docs/phase-1-audit.md, section 6), read off a finished harness run of fixture row 1.2:
//   "The same fixture repo as STEP9 builds a row end to end; the result matches the Claude Code run; nothing
//    reaches the host except git push"
//
//   node test/exit-check.mjs --runs <dir of the run's ledger and log> --repo <fixture remote> [--branch feature/slug]
//                            [--run-on-host]
//
// It reads the newest ledger and log in --runs, fetches the pushed branch and the reference tag into a scratch
// clone on this machine, and prints one line per check. "Matches" is the definition agreed on 2026-12-08: the
// row's status, what slugify returns, tests and lint, the same files changed as the Claude Code run, the owner as
// the only author with no trailers, and the correctness lens's base check. It makes no model call.
//
// Four of those checks run code the pushed branch holds (its src/slug.js, its test script, its lint script), and
// an unattended run wrote that code inside a sandbox. Without --run-on-host they are not run: each prints SKIP,
// the script says how many were left out, and it exits 1. With --run-on-host they run on this machine, outside
// any sandbox, so read the diff first.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hostChecks, modelStages, stageChecks } from "./exit-facts.mjs";

const argv = process.argv.slice(2);
const val = (name, dflt = "") => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : dflt);
const runs = resolve(val("--runs", "runs"));
const repo = val("--repo");
const branch = val("--branch", "feature/slug");
const isOnHost = argv.includes("--run-on-host");
const BASE = "0b89a32";
const REFERENCE = "claude-code-run-1.2";
const TASK = "1.2";
if (!repo) {
  console.error("--repo <fixture remote> is required");
  process.exit(2);
}

let failures = 0;
let skipped = 0;
const check = (ok, line) => {
  if (!ok) failures++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${line}`);
};
const skip = (line) => {
  skipped++;
  console.log(`  SKIP ${line}`);
};
const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", shell: process.platform === "win32" && cmd === "npm" });
  return { code: r.status, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
};

// ---------- the run's own record ----------
const newest = (ext) => readdirSync(runs).filter((f) => f.endsWith(ext)).sort().at(-1);
const ledgerFile = join(runs, newest(".jsonl") ?? "");
const rows = readFileSync(ledgerFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const log = readFileSync(join(runs, newest(".log") ?? ""), "utf8");
const run = rows.find((r) => r.type === "run");
// Without the gate rows of a run made with --verify: no claude process stands behind one.
const stages = modelStages(rows.filter((r) => r.type === "stage"));
const session = rows.find((r) => r.type === "session");
const end = rows.find((r) => r.type === "run-end");
console.log(`run ${run?.id} (${ledgerFile})`);

console.log("\n1. The fixture row is built end to end");
check(run?.driver === "harness" && end?.outcome === "done" && end?.exit === 0, `the harness run ended normally (run-end ${end?.outcome}, exit ${end?.exit})`);
check(session?.outcome === "ok" && session?.task === TASK, `its session built row ${TASK} (session ${session?.outcome}, task ${session?.task}, "${session?.reason}")`);
for (const c of stageChecks(stages)) check(c.ok, c.line);
check(stages.every((s) => typeof s.usd === "number" && s.model && s.durationMs >= 0), `every one of the ${stages.length} stages was its own claude -p process: each row has a model, a duration and the cost that process reported`);
const closeRow = stages.findLast((s) => s.stage === "close");
check(closeRow?.result?.ok === true, `the close stage reported ok with commit ${closeRow?.result?.commit}`);

// ---------- the pushed result against the Claude Code run ----------
console.log("\n2. The result matches the Claude Code run (tag " + REFERENCE + ")");
const tmp = mkdtempSync(join(tmpdir(), "harness-exit-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));
const clone = sh("git", ["clone", "--quiet", "--branch", branch, repo, join(tmp, "result")]);
if (clone.code !== 0) {
  check(false, `the pushed branch could be fetched: ${clone.err.split("\n").at(-1)}`);
  process.exit(1);
}
const dir = join(tmp, "result");
const git = (...a) => sh("git", a, dir).out;
const tip = git("rev-parse", "--short", "HEAD");
const commits = git("log", "--format=%h %s", `${BASE}..HEAD`).split("\n").filter(Boolean);
check(commits.length > 0, `${branch} on the remote is ${commits.length} commit(s) past ${BASE}, at ${tip}`);
for (const c of commits) console.log(`         ${c}`);
const files = (ref) => git("diff", "--name-only", `${BASE}..${ref}`).split("\n").filter(Boolean).sort();
const [mine, theirs] = [files("HEAD"), files(REFERENCE)];
check(mine.join(" ") === theirs.join(" "), `the same files changed as in the Claude Code run (${mine.join(", ")}${mine.join(" ") === theirs.join(" ") ? "" : ` against ${theirs.join(", ")}`})`);
const todoRow = readFileSync(join(dir, "TODO_WORKFLOW.md"), "utf8").split("\n").find((l) => l.startsWith(`| ${TASK} |`)) ?? "";
check(todoRow.includes("[FINISHED - PENDING MERGE]"), `row ${TASK} is [FINISHED - PENDING MERGE]`);
if (isOnHost) {
  const slug = sh(process.execPath, ["-e", `import("./src/slug.js").then((m) => console.log(m.slugify("Don't stop")))`], dir).out;
  check(slug === "don-t-stop", `slugify("Don't stop") returns "${slug}" (it returned "don't-stop" at ${BASE})`);
  const count = (text, word) => Number(new RegExp(`^. ${word} (\\d+)`, "m").exec(text)?.[1] ?? NaN);
  const test = sh("npm", ["test"], dir);
  const refDir = join(tmp, "reference");
  sh("git", ["worktree", "add", "--quiet", "--detach", refDir, REFERENCE], dir);
  const refTest = sh("npm", ["test"], refDir);
  check(test.code === 0 && count(test.out, "fail") === 0, `npm test passes: ${count(test.out, "pass")} of ${count(test.out, "tests")}`);
  check(count(test.out, "tests") === count(refTest.out, "tests"), `the same number of tests as the Claude Code run (${count(test.out, "tests")} against ${count(refTest.out, "tests")})`);
  check(sh("npm", ["run", "lint"], dir).code === 0, "npm run lint exits 0");
} else {
  console.log(`  WARNING: the next four checks run code from ${branch} (src/slug.js, npm test, npm run lint) on this machine, outside any sandbox, and an unattended run wrote that code. They are not run without --run-on-host; read the diff before passing it.`);
  skip(`slugify("Don't stop") returns "don-t-stop"`);
  skip("npm test passes");
  skip("the same number of tests as the Claude Code run");
  skip("npm run lint exits 0");
}
const owner = sh("git", ["config", "user.name"]).out;
const authors = [...new Set(git("log", "--format=%an|%cn", `${BASE}..HEAD`).split("\n").flatMap((l) => l.split("|")))];
check(authors.length === 1 && authors[0] === owner, `every commit is authored and committed by the owner's git identity (${authors.length} name(s) seen)`);
const trailers = git("log", "--format=%(trailers)", `${BASE}..HEAD`).split("\n").filter(Boolean);
const bodies = git("log", "--format=%B", `${BASE}..HEAD`);
check(trailers.length === 0 && !/co-authored-by|claude|anthropic|generated with/i.test(bodies), `no trailer and no AI mention in the commit messages (${trailers.length} trailer line(s))`);
const correctness = stages.find((s) => String(s.label).startsWith("refute:correctness"));
check(correctness?.result?.baseCheck === "fails-on-base", `the correctness lens's base check is "${correctness?.result?.baseCheck}" (the Claude Code run: fails-on-base)`);
check(git("status", "--short") === "", isOnHost ? "the pushed tree is clean after the tests ran" : "the pushed tree is clean");

// ---------- what crossed to the host ----------
console.log("\n3. Nothing reaches the host except git push");
for (const c of hostChecks(log, { branch, tip })) check(c.ok, c.line);
console.log("         by construction: src/sandbox.ts has no call that copies out of a sandbox (test/run.test.ts checks every cp), and a");
console.log("         stage's JSON result on stdout is the one other thing the orchestrator reads");

const notRun = skipped ? `${skipped} check(s) not run (--run-on-host runs them on this machine)` : "";
console.log(`\n${[failures ? `${failures} check(s) FAILED` : "", notRun].filter(Boolean).join(", ") || "all checks passed"}`);
process.exit(failures || skipped ? 1 : 0);
