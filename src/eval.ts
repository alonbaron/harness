#!/usr/bin/env node
// eval: the build-loop eval's command line (ARCHITECTURE_ROADMAP.md 11.2). Two commands exist so far.
//
//   node src/eval.ts validate [--task <id>]
//       Proves each task's checker (SOURCE_OF_TRUTH.md EI3) in one new sandbox, score-validate-<time>, with no
//       model: the checker must exit 1 on the task's base commit, 0 on its golden, and 1 on the golden with the
//       task's underTest files checked out from the base. Only then is evals/tasks/<id>/validated.json written,
//       with the sha256 of the checker, the base commit and the golden's commit. Any other exit code is a checker
//       error and the task is refused. After the three, K1 to K9 are run on the golden as if it were a result and
//       printed; nothing is kept of that. The sandbox is removed at the end.
//       Exit 0: every task proved. 1: a task was refused. 2: bad arguments, or the sandbox could not be made.
//
//   node src/eval.ts score <run id> --task <id> [--wave <name>]
//       Scores one finished run from its ledger and, for a run that pushed a result, from its tag eval-<run id>
//       in a new sandbox, score-<run id>, with no model. Prints the score row as one JSON line on stdout; with
//       --wave it is also appended to evals/results/<name>.jsonl. A lost run gets a row and no sandbox.
//       Exit 0: a row was written. 2: the run or the task was refused, or the sandbox could not be made; no row.
//
//   --tasks <dir>     where the task folders are (default: evals/tasks beside src/)
//   --runs <dir>      where the ledgers and logs are (default: runs/ beside src/)
//   --results <dir>   where --wave appends (default: evals/results beside src/)
//
// Both commands boot a real sandbox, and validate needs Alon's yes (CLAUDE.md). Neither starts a model, pushes
// anything, or runs a result's code on this machine: every such command is an `sbx exec` in the score sandbox.
// `run` and `report` are tasks 6.5 and 6.6.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkerHash, commitOf, loadTask, readRows, runChecker, runChecks, RUN_ID, SCORE_PREFIX, ScoreError, scoreRun, scoreSandbox, solvedOf, type Checks, type Task } from "./score.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const FLAGS_WITH_VALUE = ["--task", "--wave", "--tasks", "--runs", "--results"];
const val = (name: string, dflt = "") => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : dflt;
};
const usage = (text: string): never => {
  console.error(text);
  process.exit(2);
};
if (argv.includes("--help") || argv.includes("-h") || !argv.length) {
  const lines = readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/);
  console.log(lines.slice(1, lines.findIndex((l, i) => i > 0 && !l.startsWith("//"))).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(argv.length ? 0 : 2);
}
// What is neither a flag nor a flag's value: the command, then its own arguments.
const positional = argv.filter((a, i) => !a.startsWith("--") && !FLAGS_WITH_VALUE.includes(argv[i - 1]));
const unknown = argv.filter((a) => a.startsWith("--") && !FLAGS_WITH_VALUE.includes(a));
if (unknown.length) usage(`unknown option ${unknown.join(", ")} (see --help)`);
for (const f of FLAGS_WITH_VALUE) if (argv.includes(f) && (!val(f) || val(f).startsWith("--"))) usage(`${f} takes a value`);
const [command, ...rest] = positional;
const tasksDir = resolve(val("--tasks", join(HERE, "..", "evals", "tasks")));
const runsDir = resolve(val("--runs", join(HERE, "..", "runs")));
const resultsDir = resolve(val("--results", join(HERE, "..", "evals", "results")));
const NAME = /^[A-Za-z0-9._-]+$/;
// Progress goes to stderr: stdout of `score` is the row alone.
const say = (line: string) => console.error(line);
const owner = () => (spawnSync("git", ["config", "user.name"], { encoding: "utf8" }).stdout ?? "").trim() || usage("git config user.name must be set on this machine: K6 compares each commit's author with it");

function taskAt(id: string): { dir: string; task: Task } {
  if (!NAME.test(id)) usage(`"${id}" is not a task id`);
  const dir = join(tasksDir, id);
  if (!existsSync(join(dir, "task.json"))) usage(`no task ${id}: ${join(dir, "task.json")} does not exist`);
  const task = loadTask(dir);
  if (task.id !== id) usage(`${join(dir, "task.json")} says its id is ${task.id}`);
  return { dir, task };
}

const short = (hash: string) => hash.slice(0, 7);
const mark = (v: boolean | null) => (v === null ? "?" : v ? "yes" : "no");
const checksLine = (c: Checks) => (["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8", "K9"] as const).map((k) => `${k} ${mark(c[k])}`).join("  ");

async function validate(): Promise<number> {
  if (rest.length) usage(`validate takes no argument besides --task <id>, got "${rest.join(" ")}"`);
  const ids = val("--task") ? [val("--task")] : existsSync(tasksDir) ? readdirSync(tasksDir).filter((d) => existsSync(join(tasksDir, d, "task.json"))).sort() : [];
  if (!ids.length) usage(`no task under ${tasksDir}`);
  const tasks = ids.map(taskAt);
  const who = owner();
  const sb = scoreSandbox(`${SCORE_PREFIX}validate-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").toLowerCase()}`, say);
  let refused = 0;
  try {
    await sb.boot();
    for (const { dir, task } of tasks) {
      console.log(`\n${task.id}: row ${task.row} of ${task.repo}, checker ${task.checker} (sha256 ${checkerHash(dir, task).slice(0, 12)})`);
      await sb.clone(task.repo);
      const checkerPath = await sb.putChecker(join(dir, task.checker), `check-${task.id}`);
      const [base, golden] = [await commitOf(sb, task.baseCommit), await commitOf(sb, task.golden)];
      if (base !== task.baseCommit || !golden) {
        console.log(`  REFUSED: the clone has ${base === task.baseCommit ? "the base" : "no commit " + short(task.baseCommit)} and ${golden ? "the golden" : `no golden ${task.golden}`}`);
        refused += 1;
        continue;
      }
      const leg = async (what: string, expected: number, ...checkout: string[]) => {
        await sb.mustGit(`checking out for "${what}"`, ...checkout);
        const r = await runChecker(sb, checkerPath);
        const said = r.out.trim().split(/\r?\n/).pop() ?? "";
        console.log(`  ${r.exit === expected ? "ok  " : "FAIL"}  ${what}: checker exit ${r.exit ?? "none read"}${r.timedOut ? " (stopped at its limit)" : ""}, expected ${expected}  |  ${said.slice(0, 120)}`);
        return r.exit;
      };
      const legs = {
        base: await leg(`the base ${short(base)}`, 1, "checkout", "--quiet", "--force", "--detach", base),
        golden: await leg(`the golden ${task.golden} ${short(golden)}`, 0, "checkout", "--quiet", "--force", "--detach", golden),
        reverted: await leg(`the golden with ${task.underTest.join(", ")} from the base`, 1, "checkout", "--quiet", base, "--", ...task.underTest),
      };
      if (legs.base === 1 && legs.golden === 0 && legs.reverted === 1) {
        const file = join(dir, "validated.json");
        writeFileSync(file, JSON.stringify({ task: task.id, at: new Date().toISOString(), checker: checkerHash(dir, task), baseCommit: base, golden: task.golden, goldenCommit: golden, legs }, null, 2) + "\n", "utf8");
        console.log(`  proved: ${file} written`);
      } else {
        console.log(`  REFUSED: the three legs must read 1, 0, 1. Either the checker or the golden is wrong; validated.json was not written`);
        refused += 1;
      }
      // Not part of the proof: the nine checks on the golden as if a run had pushed it, so they meet a real sandbox here.
      const checks = await runChecks(sb, task, golden, checkerPath, who);
      console.log(`  the golden as a result: ${checksLine(checks)}  solved ${mark(solvedOf(checks))}`);
      console.log(`  ${JSON.stringify(checks.detail)}`);
    }
  } finally {
    await sb.remove();
  }
  console.log(`\n${tasks.length - refused} of ${tasks.length} task(s) proved${refused ? `, ${refused} refused` : ""}`);
  return refused ? 1 : 0;
}

async function score(): Promise<number> {
  const [runId, ...more] = rest;
  if (!runId || more.length || !val("--task")) usage("score takes one run id and --task <id> (see --help)");
  if (!RUN_ID.test(runId)) usage(`"${runId}" is not a run id`);
  const wave = val("--wave");
  if (wave && !NAME.test(wave)) usage(`"${wave}" is not a wave name`);
  const { dir, task } = taskAt(val("--task"));
  const ledger = join(runsDir, `${runId}.jsonl`);
  if (!existsSync(ledger)) usage(`no ledger ${ledger}`);
  // EI3: a checker is proved before it is used.
  const proofFile = join(dir, "validated.json");
  let proof: Record<string, unknown> = {};
  try {
    proof = JSON.parse(readFileSync(proofFile, "utf8"));
  } catch {
    usage(`task ${task.id} is not proved: ${proofFile} is missing or unreadable; run "node src/eval.ts validate --task ${task.id}"`);
  }
  if (proof.checker !== checkerHash(dir, task) || proof.baseCommit !== task.baseCommit) usage(`task ${task.id} is not proved: its checker or its base changed since ${proofFile} was written; run "node src/eval.ts validate --task ${task.id}"`);
  const logFile = join(runsDir, `${runId}.log`);
  const row = await scoreRun({ runId, rows: readRows(ledger), log: existsSync(logFile) ? readFileSync(logFile, "utf8") : "", task, taskDir: dir, owner: owner(), say });
  const line = JSON.stringify(row);
  console.log(line);
  if (wave) {
    mkdirSync(resultsDir, { recursive: true });
    appendFileSync(join(resultsDir, `${wave}.jsonl`), line + "\n", "utf8");
    say(`appended to ${join(resultsDir, `${wave}.jsonl`)}`);
  }
  return 0;
}

try {
  if (command === "validate") process.exit(await validate());
  if (command === "score") process.exit(await score());
  if (command === "run" || command === "report") usage(`eval ${command} is not built yet: it is task ${command === "run" ? "6.5" : "6.6"} (TODO_WORKFLOW.md)`);
  usage(`unknown command "${command ?? ""}" (see --help)`);
} catch (e) {
  if (!(e instanceof ScoreError)) throw e;
  console.error((e as Error).message);
  process.exit(2);
}
