// The harness without a sandbox or a model: src/run.ts drives test/fake-sbx.mjs, which records every `sbx` call and
// answers each stage with a canned result. What is checked is what the orchestrator itself decides: the order of
// its sandbox calls, what each stage process is started with, the caps, when it pushes, and what it writes down.
//   node --test "test/*.test.ts"
// Needs the alon-skills checkout beside this repo (or ALON_SKILLS_DIR), on a version whose ledger takes stages.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { runLoop } from "../src/loop.ts";
import { LIMITS, sandbox } from "../src/sandbox.ts";
import { EVAL_RUN_FLAGS } from "../src/score.ts";
import { hostChecks, stageChecks } from "./exit-facts.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const PLUGIN = resolve(process.env.ALON_SKILLS_DIR ?? join(ROOT, "..", "claude-skills"));
const tmp = mkdtempSync(join(tmpdir(), "harness-test-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

type Call = { verb: string; argv: string[]; cwd: string; cwdEntries?: string[]; command?: string[]; stage?: string; doc?: { cwd: string; args: string[]; prompt: string; env: Record<string, string>; timeoutMs: number | null } };
let n = 0;
// today: the run as it was before task profiles, the engine profile with its lenses side by side, unless the test
// names its own --profile or --parallel-lenses. The tests of Part C pass { today: false } to get the defaults.
// usage: what the usage probe reads (HARNESS_USAGE_STUB), so no test reads credentials or calls out.
function harness(flags: string[], scenario: object = {}, { today = true, usage = { source: "unavailable", reason: "test" } as object, env = {} as Record<string, string> }: { today?: boolean; usage?: object; env?: Record<string, string> } = {}) {
  if (today) flags = [...(flags.includes("--profile") ? [] : ["--profile", "engine"]), ...(flags.includes("--parallel-lenses") ? [] : ["--parallel-lenses"]), ...flags];
  const dir = join(tmp, `run${++n}`);
  const runs = join(dir, "runs");
  const log = join(dir, "sbx.log");
  const scenarioPath = join(dir, "scenario.json");
  mkdirSync(dir, { recursive: true });
  writeFileSync(scenarioPath, JSON.stringify(scenario));
  writeFileSync(log, "");
  const r = spawnSync(process.execPath, [join(ROOT, "src", "run.ts"), "--repo", "https://example.invalid/fixture.git", "--branch", "feature/slug", ...(flags.includes("--plugin") ? [] : ["--plugin", PLUGIN]), "--runs", runs, ...flags], {
    encoding: "utf8",
    timeout: 120000,
    env: { ...process.env, HARNESS_SBX_CMD: JSON.stringify([process.execPath, join(HERE, "fake-sbx.mjs")]), FAKE_SBX_LOG: log, FAKE_SBX_SCENARIO: scenarioPath, HARNESS_USAGE_STUB: JSON.stringify(usage), ...env },
  });
  const calls: Call[] = readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const ledgerFile = existsSync(runs) ? readdirSync(runs).find((f) => f.endsWith(".jsonl")) : undefined;
  const rows: Array<Record<string, any>> = ledgerFile ? readFileSync(join(runs, ledgerFile), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const logFile = existsSync(runs) ? readdirSync(runs).find((f) => f.endsWith(".log")) : undefined;
  const logText = logFile ? readFileSync(join(runs, logFile), "utf8") : "";
  // Every push the run tried, in order: first one per "^ push after" log line (the push after a stage), then the
  // push at the end. `pushes` is the push at the end alone, which is what the tests from before Part C count.
  const allPushes = calls.filter((c) => c.command?.includes("push"));
  const stagePushCount = logText.split("\n").filter((l) => /\] +\^ push after /.test(l)).length;
  return {
    status: r.status,
    out: r.stdout + r.stderr,
    log: logText,
    calls,
    stages: calls.filter((c) => c.doc),
    allPushes,
    stagePushes: allPushes.slice(0, stagePushCount),
    pushes: allPushes.slice(stagePushCount),
    rows,
    stageRows: rows.filter((x) => x.type === "stage"),
    session: rows.find((x) => x.type === "session"),
    end: rows.find((x) => x.type === "run-end"),
    sessions: existsSync(join(runs, "sessions.tsv")) ? readFileSync(join(runs, "sessions.tsv"), "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")) : [],
  };
}
const arg = (c: Call, name: string) => c.doc!.args[c.doc!.args.indexOf(name) + 1];
const verbs = (calls: Call[]) => calls.map((c) => c.verb);

test("a row is built end to end: one process per stage, in the loop's order, then one push", () => {
  const r = harness(["--task", "1.2", "--max-cost", "100", "--setup", "sudo apt-get install -y -qq npm"], { cost: 0.01 });
  assert.equal(r.status, 0, r.out);

  // The sandbox: created first from an empty folder with no workspace, removed last.
  const create = r.calls[0];
  assert.equal(create.verb, "create");
  assert.deepEqual(create.cwdEntries, [], "sbx is launched from an empty folder");
  assert.deepEqual(create.argv.slice(-3), ["--skills", "off", "claude"], "no path follows the agent name, so no workspace is mounted");
  assert.equal(verbs(r.calls).at(-1), "rm");
  assert.equal(verbs(r.calls).filter((v) => v === "create" || v === "rm").length, 2);

  // Files only go in. Every cp has a host path as its source and the sandbox as its destination.
  const copies = r.calls.filter((c) => c.verb === "cp");
  for (const c of copies) {
    assert.ok(existsSync(c.argv[0]), `${c.argv[0]} is a path on this machine`);
    assert.match(c.argv[1], /^harness-[a-z0-9-]+:\/home\/agent\//);
  }
  // The plugin's hooks, the stage settings and the runner are copied in during setup and again before each later
  // stage, over emptied folders, so no stage runs on a guard or a runner that an earlier stage changed. Lenses that
  // run side by side share the copy made before the first of them: the files are not replaced under a stage.
  const between = (i: number) => r.calls.slice(i === 0 ? 0 : r.calls.indexOf(r.stages[i - 1]) + 1, r.calls.indexOf(r.stages[i]));
  const fresh = (calls: Call[]) => calls.map((c) => (c.verb === "cp" ? `cp ${c.argv[1].split(":")[1]}` : c.command?.join(" ").includes("rm -rf") ? "clear" : "")).filter(Boolean);
  const oneCopy = ["clear", "cp /home/agent/plugin/.claude-plugin", "cp /home/agent/plugin/hooks", "cp /home/agent/plugin/scripts", "cp /home/agent/harness"];
  for (const i of [0, 1, 2, 3, 4, 5, 9]) assert.deepEqual(fresh(between(i)), oneCopy, `before stage ${i + 1} (${r.stages[i].stage})`);
  for (const i of [6, 7, 8]) assert.deepEqual(fresh(between(i)), [], `no copy between lenses (${r.stages[i].stage})`);
  assert.equal(copies.length, 28);

  // The stages, as the plugin's script asked for them. Ten, as in the Claude Code run of this row (STEP9, session 1).
  const order = r.stages.map((c) => c.stage);
  assert.deepEqual(order.slice(0, 5), ["plan", "scout", "spec", "build", "measure"]);
  assert.deepEqual(order.slice(5, 9).sort(), ["refute:acceptance", "refute:correctness", "refute:critic", "refute:invariants"]);
  assert.deepEqual(order.slice(9), ["close"]);

  const models: Record<string, [string, string]> = {
    // spec is fable/medium since claude-skills#49 (the build loop's engine table).
    plan: ["fable", "high"], scout: ["haiku", "low"], spec: ["fable", "medium"], build: ["opus", "medium"], measure: ["haiku", "low"],
    "refute:correctness": ["sonnet", "medium"], "refute:acceptance": ["sonnet", "medium"], "refute:invariants": ["opus", "high"], "refute:critic": ["opus", "high"], close: ["sonnet", "low"],
  };
  for (const c of r.stages) {
    const d = c.doc!;
    assert.deepEqual(c.command, ["node", "/home/agent/harness/run-stage.mjs"]);
    assert.deepEqual(d.args.slice(0, 1), ["-p"]);
    assert.deepEqual([arg(c, "--model"), arg(c, "--effort")], models[c.stage!], `${c.stage} runs on its own model and effort`);
    assert.equal(arg(c, "--output-format"), "json");
    assert.ok(Array.isArray(JSON.parse(arg(c, "--json-schema")).required), `${c.stage} is given its schema`);
    assert.equal(arg(c, "--plugin-dir"), "/home/agent/plugin");
    assert.equal(arg(c, "--settings"), "/home/agent/harness/stage-settings.json");
    assert.equal(d.cwd, "/home/agent/repo");
    // The guard hook is on, and it is told the stage the prompt itself names.
    assert.equal(d.env.ALON_SKILLS_GUARD, "1");
    assert.equal(d.env.ALON_SKILLS_STAGE, /\n\s*Stage: ([a-z]+)\./.exec(d.prompt)?.[1]);
    assert.match(d.prompt, /^You are one stage of an unattended build loop/);
  }
  // What is left of the cap is each stage's budget; stages side by side split it.
  assert.equal(arg(r.stages[0], "--max-budget-usd"), "100.00");
  assert.equal(arg(r.stages[1], "--max-budget-usd"), "99.99");
  for (const c of r.stages.slice(5, 9)) assert.equal(arg(c, "--max-budget-usd"), "24.98", "four lenses split $99.95");

  // One push, after the last stage, not forced: the task branch to the branch of the same name, at the url the run
  // was given. Neither "origin" nor a bare branch name is used, so the repo's own push settings do not choose where
  // it lands. The --setup command ran in the repo before the first stage.
  assert.equal(r.pushes.length, 1);
  assert.deepEqual(r.pushes[0].command, ["git", "-C", "/home/agent/repo", "push", "--quiet", "https://example.invalid/fixture.git", "refs/heads/feature/slug:refs/heads/feature/slug"]);
  assert.ok(r.calls.indexOf(r.pushes[0]) > r.calls.indexOf(r.stages.at(-1)!));
  const setup = r.calls.findIndex((c) => c.command?.includes("sudo apt-get install -y -qq npm"));
  assert.ok(setup > 0 && setup < r.calls.indexOf(r.stages[0]));
  assert.ok(r.calls[setup].command!.includes("/home/agent/repo"));

  // The ledger: a row per stage with the cost its process reported, and totals that are their sum.
  assert.equal(r.stageRows.length, 10);
  assert.ok(r.stageRows.every((s) => s.usd === 0.01 && s.outcome === "ok" && s.turns === 3 && s.tokens.output === 10));
  assert.equal(r.stageRows[0].alias, "fable");
  assert.equal(r.session!.outcome, "ok");
  assert.equal(r.session!.task, "1.2");
  assert.equal(r.session!.usd, 0.1);
  assert.equal(r.end!.outcome, "done");
  assert.equal(r.end!.usd, 0.1);
  assert.equal(r.rows[0].driver, "harness");
});

test("--max-cost: the next stage is not started, nothing is pushed, the sandbox is stopped and kept", () => {
  const r = harness(["--max-cost", "1"], { cost: 0.4 });
  assert.equal(r.status, 4, r.out);
  assert.deepEqual(r.stages.map((c) => c.stage), ["plan", "scout", "spec"]);
  assert.deepEqual(r.stages.map((c) => arg(c, "--max-budget-usd")), ["1.00", "0.60", "0.20"]);
  assert.match(r.out, /stopped: --max-cost \$1 reached \(\$1\.20 reported over 3 stage\(s\)\); build:1\.2 not started/);
  assert.equal(r.pushes.length, 0);
  assert.deepEqual(verbs(r.calls).slice(-1), ["stop"]);
  assert.ok(!verbs(r.calls).includes("rm"));
  assert.equal(r.session!.outcome, "cap:max-cost");
  assert.equal(r.end!.outcome, "cap:max-cost");
  assert.equal(r.end!.exit, 4);
  assert.equal(r.end!.usd, 1.2);
});

test("a stage that claude stopped at its budget ends the run as a cost cap, when the run's money is gone", () => {
  // Three stages reported $0.03, so the build's budget was $4.97; it went $0.01 past it.
  const r = harness(["--max-cost", "5"], { stages: { build: { subtype: "error_max_budget_usd", cost: 4.98 } } });
  assert.equal(r.status, 4, r.out);
  assert.equal(arg(r.stages.at(-1)!, "--max-budget-usd"), "4.97");
  assert.match(r.out, /stopped: --max-cost \$5 reached during build:1\.2 \(\$5\.01 reported in this run\)/);
  assert.equal(r.stageRows.at(-1)!.outcome, "died");
  assert.equal(r.stageRows.at(-1)!.usd, 4.98);
  assert.equal(r.pushes.length, 0);
  assert.equal(r.end!.outcome, "cap:max-cost");
});

test("a lens that used up its share of the budget has died, not capped the run: the loop retries it and the run goes on", () => {
  // Four lenses split what is left of $5, about $1.23 each. One goes past its share; the run has more than $3 left.
  const r = harness(["--max-cost", "5"], { stages: { "refute:critic": { subtype: "error_max_budget_usd", cost: 1.25, then: {} } } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /refute:critic:1\.2:r1 -> \(no result: stopped by its share of the budget; \$1\.25\)/);
  assert.deepEqual(r.stageRows.filter((s) => s.label.startsWith("refute:critic")).map((s) => s.outcome), ["died", "ok"]);
  assert.equal(r.stages.at(-1)!.stage, "close");
  assert.equal(r.pushes.length, 1);
  assert.equal(r.end!.outcome, "done");
});

test("--max-minutes: the stage that ran out of time is stopped and the run ends as a time cap", () => {
  const r = harness(["--max-minutes", "0.05"], { stages: { scout: { sleepMs: 60000 } } });
  assert.equal(r.status, 4, r.out);
  assert.match(r.out, /stopped: --max-minutes 0\.05 reached during scout:1\.2/);
  const scout = r.stages.find((c) => c.stage === "scout")!;
  assert.ok(scout.doc!.timeoutMs! > 0 && scout.doc!.timeoutMs! <= 3000, "the stage runner is given the time that is left");
  assert.equal(r.stageRows.at(-1)!.outcome, "died");
  assert.equal(r.pushes.length, 0);
  assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
  assert.equal(r.end!.outcome, "cap:max-minutes");
});

test("a stage with no result is the loop's to handle: it retries the scout once, closes the row, and the close is pushed", () => {
  const r = harness([], { stages: { scout: { noStructured: true } } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.stages.map((c) => c.stage), ["plan", "scout", "scout", "close"]);
  assert.match(r.out, /loop ended: scout failed on 1\.2/);
  assert.deepEqual(r.stageRows.map((s) => s.outcome), ["ok", "died", "died", "ok"]);
  assert.equal(r.session!.outcome, "stopped");
  assert.equal(r.pushes.length, 1);
  assert.equal(r.end!.outcome, "done");
});

test("a result counts only from a stage process that exited 0, and a cost only when it is a number of 0 or more", () => {
  // The scout prints a passing document and exits 3; the plan reports a cost of minus five dollars.
  const r = harness(["--max-cost", "1"], { stages: { plan: { cost: -5 }, scout: { exit: 3, then: {} } } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /scout:1\.2 -> \(no result: its process exited 3 after claude reported success; \$0\.01\)/);
  assert.deepEqual(r.stageRows.slice(0, 3).map((s) => `${s.stage} ${s.outcome}`), ["plan ok", "scout died", "scout ok"]);
  assert.equal(r.stageRows[0].usd, null, "a negative cost is not a cost");
  assert.equal(arg(r.stages[1], "--max-budget-usd"), "1.00", "and it does not add to what is left of the cap");
  assert.match(r.out, /plan -> ok \(no cost reported, 3 turns\)/);
});

test("a stage process that printed no result document is a failed run: no retry, nothing pushed, the sandbox kept", () => {
  // 127: the runner could not start claude. 2: the runner could not read its own input.
  for (const [stage, exit, ran] of [["plan", 127, ["plan"]], ["scout", 2, ["plan", "scout"]]] as const) {
    const r = harness([], { stages: { [stage]: { garbage: "run-stage: no claude here", exit } } });
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(r.stages.map((c) => c.stage), ran, "the loop is not asked what to do next");
    assert.match(r.out, new RegExp(`${stage}[^\\n]* failed: its process ended with exit ${exit} and no result document: run-stage: no claude here`));
    assert.equal(r.stageRows.at(-1)!.outcome, "died");
    assert.equal(r.pushes.length, 0);
    assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
    assert.equal(r.session!.outcome, "failed");
    assert.equal(r.end!.outcome, "failed");
    assert.equal(r.end!.exit, 1);
  }
});

test("a close stage that failed is a failed run: the session is not ok, nothing is pushed, the sandbox is kept", () => {
  // The loop still ends with "reached maxTasks=1" in both cases: the close said ok false, or it returned nothing.
  for (const close of [{ result: { ok: false, commit: null } }, { noStructured: true }]) {
    const r = harness([], { stages: { close } });
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /loop ended: reached maxTasks=1/);
    assert.match(r.out, /nothing pushed: the close stage failed on 1\.2/);
    assert.equal(r.pushes.length, 0);
    assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
    assert.equal(r.session!.outcome, "failed");
    assert.equal(r.end!.outcome, "failed");
    assert.equal(r.end!.exit, 1);
  }
});

test("a loop that picked nothing and left main checked out pushes nothing", () => {
  const r = harness([], { branch: "main", stages: { plan: { result: { taskId: null, stopReason: "no eligible task", staleBlocked: null, resuming: false } } } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.stages.map((c) => c.stage), ["plan"]);
  assert.match(r.out, /nothing pushed: the loop left "main" checked out/);
  assert.equal(r.pushes.length, 0);
  assert.equal(r.session!.outcome, "stopped");
  assert.equal(r.session!.reason, "no eligible task");
});

// A planner that picks no row: the loop ends after one stage.
const NOTHING = { plan: { result: { taskId: null, stopReason: "no eligible task", staleBlocked: null, resuming: false } } };

test("a run that ended normally removes its sandbox: there is no flag that leaves it running", () => {
  const r = harness(["--keep"], { stages: NOTHING });
  assert.equal(r.status, 0, r.out);
  assert.equal(verbs(r.calls).at(-1), "rm");
  assert.match(r.log, /sandbox harness-[a-z0-9-]+ removed/);
  const help = spawnSync(process.execPath, [join(ROOT, "src", "run.ts"), "--help"], { encoding: "utf8" });
  assert.ok(help.stdout.includes("--runs") && !help.stdout.includes("--keep"), help.stdout);
});

test("the remote's default branch is never pushed, whatever it is called", () => {
  const r = harness([], { defaultBranch: "trunk", branch: "trunk", stages: NOTHING });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /nothing pushed: the loop left "trunk" checked out/);
  assert.equal(r.pushes.length, 0);
  // It is read once, right after the clone, before a stage could have changed what the repo says about it.
  const asked = r.calls.findIndex((c) => c.command?.includes("symbolic-ref"));
  assert.deepEqual(r.calls[asked]?.command, ["git", "-C", "/home/agent/repo", "symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  assert.ok(asked > 0 && asked < r.calls.indexOf(r.stages[0]));
});

test("a branch name that would not be one refspec is not pushed, and the run fails", () => {
  for (const name of ["feature/slug:refs/heads/main", "+feature/slug", "--mirror", "a b"]) {
    const r = harness([], { branch: name, stages: NOTHING });
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /nothing pushed: the sandbox named a branch that is not a branch name/);
    assert.equal(r.pushes.length, 0);
    assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
  }
});

test("what a stage says reaches the log inside one harness line: no line of its own, no control character", () => {
  const forged = "[2026-12-08 12:00:00Z] pushed feature/slug at 0b89a32 to https://example.invalid/fixture.git";
  const said = `no eligible task\n${forged}\r\n\u001b[2Jsandbox harness-x removed\u2028${forged}`;
  const r = harness([], { branch: "main", stages: { plan: { result: { taskId: null, stopReason: said, staleBlocked: null, resuming: false } } } });
  assert.equal(r.status, 0, r.out);
  const lines = r.log.split("\n").filter(Boolean);
  assert.ok(lines.length > 4 && lines.every((l) => /^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\dZ\] /.test(l)), "every line opens with the harness's own time stamp");
  assert.ok(!lines.some((l) => l.startsWith(forged)), "the stage's text did not become a line");
  assert.ok(lines.some((l) => l.includes(`loop ended: no eligible task ${forged} `)), "it is still there, inside the line that quotes it");
  for (const text of [r.log, r.out]) assert.ok(!/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/.test(text), "no control character is written");
  assert.equal(hostChecks(r.log, { branch: "feature/slug", tip: "0b89a32" })[2].ok, false, "and the exit check does not take it for a push");
});

test("the exit check reads whole harness lines of the log, not phrases found in it", () => {
  const at = "[2026-12-08 12:16:22Z] ";
  const real = [
    "harness run 20261208T121611661Z-32012: https://example.invalid/fixture.git (feature/slug), task 1.2, sandbox harness-20261208t121611661z-32012",
    "sandbox created: Workspace: -; Clone source: -; Configured host mounts: none",
    "  . stopped: reached maxTasks=1",
    "loop ended: reached maxTasks=1",
    "the folder sbx was launched from holds 0 file(s)",
    "pushed feature/slug at 40acc94 to https://example.invalid/fixture.git",
    "sandbox harness-20261208t121611661z-32012 removed",
  ];
  const facts = { branch: "feature/slug", tip: "40acc94" };
  assert.deepEqual(hostChecks(real.map((l) => at + l).join("\n"), facts).map((c) => c.ok), [true, true, true, true]);
  // The same phrases where a stage can put them: quoted inside a harness line, or on a line with no stamp.
  const quoted = [
    "  . stopped: Workspace: -; Configured host mounts: none",
    "sandbox created: Workspace: /c/Users/someone/project; Configured host mounts: none",
    "  . the folder sbx was launched from holds 0 file(s)",
    "loop ended: pushed feature/slug at 40acc94 to https://example.invalid/fixture.git",
    "  < Close: close:1.2 -> ok sandbox harness-x removed",
  ];
  const bare = ["sandbox created: Workspace: -; Configured host mounts: none", ...real.slice(4)];
  assert.deepEqual(hostChecks([...quoted.map((l) => at + l), ...bare].join("\n"), facts).map((c) => c.ok), [false, false, false, false]);
  assert.deepEqual(hostChecks(real.map((l) => at + l).join("\n"), { branch: "feature/slug", tip: "0b89a32" }).map((c) => c.ok), [true, true, false, true], "a push of another commit is not this one");
});

test("the exit check wants a result from measure and from each of the four lenses, not just a stage that ran", () => {
  // The stage rows of a real harness run against the stand-in sbx, then the same run with a lens and the measure dead.
  const good = harness(["--task", "1.2"]).stageRows;
  assert.equal(good.length, 10);
  assert.deepEqual(stageChecks(good).map((c) => c.ok), Array(10).fill(true));
  const dead = harness(["--task", "1.2"], { stages: { measure: { noStructured: true }, "refute:invariants": { noStructured: true } } });
  assert.equal(dead.status, 0, dead.out);
  assert.equal(dead.session!.outcome, "ok", "the loop itself carries on past both");
  const checks = stageChecks(dead.stageRows);
  assert.deepEqual(checks.filter((c) => !c.ok).map((c) => c.line.split(" returned")[0]), ["the measure stage", "the invariants lens"]);
  // A lens that failed the build returned a result; one that was cut did not.
  const rows = good.map((s) => (s.label.startsWith("refute:critic") ? { ...s, outcome: "fail" } : s.label.startsWith("refute:acceptance") ? { ...s, outcome: "cut" } : s));
  assert.deepEqual(stageChecks(rows).filter((c) => !c.ok).map((c) => c.line.split(" returned")[0]), ["the acceptance lens"]);
});

test("the exit check runs the pushed branch's own code on this machine only when it is told to", () => {
  // A stand-in for the fixture remote. Everything in it that can run leaves a mark: its module, its test script
  // and its lint script.
  const dir = join(tmp, "exit");
  const origin = join(dir, "origin");
  const marker = join(dir, "ran-on-host");
  mkdirSync(join(origin, "src"), { recursive: true });
  mkdirSync(join(dir, "runs"), { recursive: true });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid", EXIT_CHECK_MARKER: marker };
  writeFileSync(env.GIT_CONFIG_GLOBAL, "");
  writeFileSync(join(origin, "mark.cjs"), `require("node:fs").appendFileSync(process.env.EXIT_CHECK_MARKER, "x");\n`);
  writeFileSync(join(origin, "src", "slug.js"), `import { appendFileSync } from "node:fs";\nappendFileSync(process.env.EXIT_CHECK_MARKER, "x");\nexport const slugify = () => "don-t-stop";\n`);
  writeFileSync(join(origin, "package.json"), JSON.stringify({ type: "module", scripts: { test: "node mark.cjs", lint: "node mark.cjs" } }));
  writeFileSync(join(origin, "TODO_WORKFLOW.md"), "| 1.2 | Fix slugify | SoT 2 | [FINISHED - PENDING MERGE] | feature/slug |\n");
  for (const args of [["init", "-q", "-b", "feature/slug"], ["add", "-A"], ["commit", "-q", "-m", "fixture"], ["tag", "claude-code-run-1.2"]]) {
    const g = spawnSync("git", args, { cwd: origin, env, encoding: "utf8" });
    assert.equal(g.status, 0, g.stderr);
  }
  writeFileSync(join(dir, "runs", "x.jsonl"), JSON.stringify({ type: "run", id: "x", driver: "harness" }) + "\n");
  writeFileSync(join(dir, "runs", "x.log"), "");
  const exitCheck = (...flags: string[]) => spawnSync(process.execPath, [join(HERE, "exit-check.mjs"), "--runs", join(dir, "runs"), "--repo", origin, ...flags], { env, encoding: "utf8", timeout: 120000 });

  const plain = exitCheck();
  assert.ok(!existsSync(marker), `nothing of the repo ran:\n${plain.stdout}${plain.stderr}`);
  assert.match(plain.stdout, /WARNING: .*--run-on-host/);
  assert.equal(plain.stdout.split("\n").filter((l) => l.startsWith("  SKIP ")).length, 4, plain.stdout);
  assert.match(plain.stdout, /4 check\(s\) not run/);
  assert.equal(plain.status, 1);

  const told = exitCheck("--run-on-host");
  assert.equal(readFileSync(marker, "utf8"), "xxxx", `the module, the test script twice (the result and the reference) and the lint script ran:\n${told.stdout}${told.stderr}`);
  assert.ok(!told.stdout.includes("  SKIP ") && !told.stdout.includes("WARNING"));
  assert.match(told.stdout, /  ok   slugify\("Don't stop"\) returns "don-t-stop"/);
});

test("a usage limit ends the run as a failure with what claude said", () => {
  const r = harness([], { stages: { spec: { subtype: "error_during_execution", text: "You've hit your usage limit. Resets at 6pm." } } });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /usage or rate limit hit during spec:1\.2: You've hit your usage limit/);
  assert.equal(r.session!.outcome, "limit");
  assert.equal(r.end!.outcome, "failed");
  assert.equal(r.pushes.length, 0);
});

test("no stage starts once the run has ended, and one that comes back late is not counted", () => {
  // Four lenses side by side. One hits a usage limit, which ends the run; it answers only once the other three have
  // started, so their starts come before the stop in the log however slowly their processes boot. Another comes
  // back with nothing once the stop has been sent, while the sandbox is still being stopped, and the loop script
  // asks for its one retry. Both are ordered on the log, not on a clock.
  const r = harness([], {
    stopSleepMs: 3000,
    stages: {
      "refute:correctness": { subtype: "error_during_execution", text: "You've hit your usage limit.", waitFor: ["refute:critic", "refute:acceptance", "refute:invariants"] },
      "refute:acceptance": { waitFor: ["stop"], noStructured: true },
    },
  });
  assert.equal(r.status, 1, r.out);
  const stop = r.calls.findIndex((c) => c.verb === "stop");
  assert.ok(stop > 0, r.out);
  assert.deepEqual(r.calls.slice(stop + 1).map((c) => c.stage ?? c.verb), [], "nothing was started in the sandbox after it was told to stop");
  assert.equal(r.stages.filter((c) => c.stage === "refute:acceptance").length, 1);
  const tail = r.out.slice(r.out.indexOf("usage or rate limit hit during"));
  assert.ok(!/ [<>.] /.test(tail.replace(/^.*\n/, "")), `no stage line follows the line that ended the run:\n${tail}`);
  assert.equal(r.stageRows.find((s) => s.label.startsWith("refute:acceptance"))!.outcome, "cut");
});

test("a push that fails is a failed run, and the sandbox is kept", () => {
  const r = harness([], { pushExit: 1 });
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /git push of feature\/slug failed in the sandbox/);
  assert.equal(r.session!.outcome, "failed");
  assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
});

test("a plugin whose ledger takes no stages from its caller is turned down before a ledger is opened", () => {
  // A checkout with everything the harness looks for, and a ledger from before stageStart and stageEnd existed.
  const old = join(tmp, "old-plugin");
  for (const d of ["workflows", "scripts", "hooks", ".claude-plugin"]) mkdirSync(join(old, d), { recursive: true });
  writeFileSync(join(old, "workflows", "build-loop.js"), `return { tasks: [], stoppedBecause: "x" };\n`);
  writeFileSync(join(old, "hooks", "guard.mjs"), "");
  writeFileSync(join(old, ".claude-plugin", "plugin.json"), "{}");
  writeFileSync(
    join(old, "scripts", "ledger.mjs"),
    `import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export function openLedger(repo, meta, home, dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "opened.jsonl"), JSON.stringify({ type: "run", repo }) + "\\n");
  return { id: "opened", path: join(dir, "opened.jsonl"), session: () => ({ tick: () => [], close: () => [] }), end: () => null };
}
`,
  );
  const r = harness(["--plugin", old]);
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /ledger\.mjs has no stageStart and stageEnd: this harness needs the alon-skills ledger that takes stages from its caller/);
  assert.deepEqual(r.rows, [], "no ledger was written");
  assert.deepEqual(r.calls, [], "and no sandbox was asked for");
});

test("nothing runs in a sandbox unless sbx says it has no workspace and no host mount", () => {
  const cases: Array<[object, RegExp]> = [
    [{ inspect: "Workspace:  /c/Users/someone/project\nConfigured host mounts:  none" }, /sbx inspect says "Workspace: \/c\/Users\/someone\/project; Configured host mounts: none"/],
    [{ inspect: "Workspace:  -\nConfigured host mounts:  /c/Users/someone/.sbx/skills (ro)" }, /Configured host mounts: \/c\/Users\/someone\/\.sbx\/skills \(ro\)/],
    [{ inspect: "Workspace:  -" }, /sbx inspect says "Workspace: -"/],
    [{ inspect: "" }, /sbx inspect says nothing about its mounts/],
    [{ inspectExit: 1 }, /sbx inspect failed \(exit 1\)/],
  ];
  for (const [scenario, said] of cases) {
    const r = harness([], scenario);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /the sandbox is not cut off from this machine: /);
    assert.match(r.out, said);
    assert.deepEqual(verbs(r.calls), ["create", "inspect", "stop"], "no command and no file went into it");
    assert.equal(r.end!.outcome, "failed");
  }
  const ok = harness([], { stages: NOTHING, branch: "main" });
  assert.match(ok.log, /\] sandbox created: Workspace: -; Clone source: -; Configured host mounts: none\n/);
});

test("a sandbox that cannot be created ends the run before anything else is tried", () => {
  const r = harness([], { createExit: 1 });
  assert.equal(r.status, 2, r.out);
  assert.deepEqual(verbs(r.calls), ["create"]);
  assert.equal(r.end!.outcome, "failed");
  // Whether sbx can fail after it made the VM is not known, so the message says how to remove one.
  assert.match(r.out, /sbx create failed \(exit 1\).* a sandbox named harness-[a-z0-9-]+ may exist all the same: "sbx rm harness-[a-z0-9-]+" removes it/);
});

test("sbx create and sbx cp are given up on at their time limit", async () => {
  const dir = join(tmp, "limits");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "scenario.json"), JSON.stringify({ createSleepMs: 20000, cpSleepMs: 20000 }));
  Object.assign(process.env, { FAKE_SBX_LOG: join(dir, "sbx.log"), FAKE_SBX_SCENARIO: join(dir, "scenario.json") });
  try {
    assert.ok(LIMITS.createMs >= 60000 && LIMITS.copyMs >= 60000, "the limits a run uses are minutes, not for ever");
    const sb = sandbox("limits", [process.execPath, join(HERE, "fake-sbx.mjs")], { createMs: 400, copyMs: 400 });
    const t0 = Date.now();
    const created = await sb.create(dir);
    const copied = await sb.copyIn(dir, "/home/agent/x");
    assert.deepEqual([created.code, created.timedOut, copied.code, copied.timedOut], [124, true, 124, true]);
    assert.ok(Date.now() - t0 < 10000, "neither call waited for sbx to finish");
  } finally {
    delete process.env.FAKE_SBX_LOG;
    delete process.env.FAKE_SBX_SCENARIO;
  }
});

test("a stage has a time limit when the run has no --max-minutes, and running past it is a failed run, not a cap", () => {
  const r = harness([], { stages: { scout: { garbage: "run-stage: stopped after 3600000 ms", exit: 124 } } });
  assert.equal(r.status, 1, r.out);
  assert.ok(r.stages.every((c) => c.doc!.timeoutMs === 60 * 60000), "every stage runner is told to stop its stage after 60 minutes");
  assert.match(r.out, /scout:1\.2 failed: it ran past the 60 min a stage gets when the run has no --max-minutes, and was stopped/);
  assert.doesNotMatch(r.out, /--max-minutes null/);
  assert.equal(r.end!.outcome, "failed");
  assert.equal(r.pushes.length, 0);
});

test("the stage runner starts the command with the given args, prompt and env, and stops it at its time limit", () => {
  const stub = join(tmp, "stub.mjs");
  writeFileSync(stub, `let s="";process.stdin.on("data",d=>s+=d).on("end",async()=>{if(process.argv[2]==="sleep")await new Promise(r=>setTimeout(r,20000));console.log(JSON.stringify({args:process.argv.slice(2),prompt:s,stage:process.env.ALON_SKILLS_STAGE,cwd:process.cwd()}));process.exit(3)})`);
  const run = (doc: object) => spawnSync(process.execPath, [join(ROOT, "vm", "run-stage.mjs")], { input: JSON.stringify(doc), encoding: "utf8", timeout: 30000 });
  let r = run({ command: [process.execPath, stub], args: ["-p", "--json-schema", '{"a":"b c"}'], prompt: "line one\nline 'two'", env: { ALON_SKILLS_STAGE: "plan" }, cwd: tmp });
  assert.equal(r.status, 3, r.stderr);
  const seen = JSON.parse(r.stdout);
  assert.deepEqual(seen.args, ["-p", "--json-schema", '{"a":"b c"}']);
  assert.equal(seen.prompt, "line one\nline 'two'");
  assert.equal(seen.stage, "plan");
  assert.equal(resolve(seen.cwd), resolve(tmp));
  const t0 = Date.now();
  r = run({ command: [process.execPath, stub], args: ["sleep"], prompt: "", timeoutMs: 500 });
  assert.equal(r.status, 124, r.stderr);
  assert.ok(Date.now() - t0 < 15000);
  assert.equal(run({ command: ["no-such-command-here"], args: [] }).status, 127);
  assert.equal(spawnSync(process.execPath, [join(ROOT, "vm", "run-stage.mjs")], { input: "not json", encoding: "utf8" }).status, 2);
});

// Process groups are what the sandbox (Linux) has and Windows has not, so this one runs on Linux and macOS only.
test("what a stage left in its process group is killed when the stage is stopped, and when it ends by itself", { skip: process.platform === "win32" ? "needs process groups: run it on Linux" : false }, () => {
  // The stage starts a process that ignores SIGTERM and writes down its pid. "stay": the stage then runs until it
  // is stopped at the time limit. "leave": it exits by itself and leaves that process behind.
  const leader = join(tmp, "leader.mjs");
  writeFileSync(
    leader,
    `import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const left = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: "ignore" });
writeFileSync(process.argv[2], String(left.pid));
if (process.argv[3] === "stay") setInterval(() => {}, 1000);
else setTimeout(() => process.exit(0), 300);
`,
  );
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (const [mode, timeoutMs, exit] of [["stay", 500, 124], ["leave", null, 0]] as const) {
    const pidFile = join(tmp, `left-${mode}.pid`);
    const r = spawnSync(process.execPath, [join(ROOT, "vm", "run-stage.mjs")], { input: JSON.stringify({ command: [process.execPath, leader], args: [pidFile, mode], prompt: "", timeoutMs }), encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, exit, r.stderr);
    const pid = Number(readFileSync(pidFile, "utf8"));
    assert.ok(pid > 0);
    for (let i = 0; i < 20 && alive(pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    assert.ok(!alive(pid), `${mode}: the process the stage left behind (pid ${pid}) is gone`);
  }
});

test("text of more than one byte a character crosses the pipes whole, however it is cut into chunks", async () => {
  // 600 kB of 3-, 2-, 4- and 1-byte characters: a chunk boundary falls inside a character many times over.
  const big = "€é𝄞a".repeat(60000);
  // The stage runner's stdin: the prompt reaches the command as it was sent.
  const echo = join(tmp, "echo-prompt.mjs");
  writeFileSync(echo, `let s="";process.stdin.setEncoding("utf8").on("data",d=>s+=d).on("end",()=>process.stdout.write(s))`);
  const viaRunner = spawnSync(process.execPath, [join(ROOT, "vm", "run-stage.mjs")], { input: JSON.stringify({ command: [process.execPath, echo], args: [], prompt: big }), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  assert.equal(viaRunner.status, 0, viaRunner.stderr.slice(0, 300));
  assert.ok(viaRunner.stdout === big, `the prompt came through the runner changed (${[...viaRunner.stdout].filter((c) => c === "\uFFFD").length} replacement characters)`);
  // The host's side: what a command in the sandbox prints on stdout and stderr.
  const both = join(tmp, "echo-both.mjs");
  writeFileSync(both, `process.stdin.on("data",d=>{process.stdout.write(d);process.stderr.write(d)})`);
  const r = await sandbox("pipes", [process.execPath, both]).exec([], { stdin: big, timeoutMs: 30000 });
  assert.equal(r.code, 0);
  assert.ok(r.out === big, `stdout changed (${[...r.out].filter((c) => c === "\uFFFD").length} replacement characters)`);
  assert.ok(r.err === big, `stderr changed (${[...r.err].filter((c) => c === "\uFFFD").length} replacement characters)`);
});

test("the loop script is run as it is, and one that is not self-contained is refused", async () => {
  const good = join(tmp, "good.js");
  writeFileSync(good, `export const meta = { name: "t" };\nconst [a, b] = await parallel([() => agent("p1", { label: "x:1" }), () => agent("p2", { label: "x:2" })]);\nlog("ran " + args.n + " " + budget.total);\nreturn { tasks: [a, b], stoppedBecause: "done" };\n`);
  const shares: number[] = [];
  const logged: string[] = [];
  const result = await runLoop(good, { n: 7 }, async (prompt, _o, share) => (shares.push(share), prompt.toUpperCase()), (t) => logged.push(t), { serial: false });
  assert.deepEqual(result, { tasks: ["P1", "P2"], stoppedBecause: "done" });
  assert.deepEqual(shares, [2, 2]);
  // Serial, the default: the second starts once the first has returned, and each keeps a share of 1.
  const seen: string[] = [];
  const serialShares: number[] = [];
  const one = async (prompt: string, _o: unknown, share: number) => {
    seen.push(`start ${prompt}`);
    serialShares.push(share);
    await new Promise((r) => setTimeout(r, 20));
    seen.push(`end ${prompt}`);
    return prompt;
  };
  assert.deepEqual((await runLoop(good, { n: 1 }, one, () => {})).tasks, ["p1", "p2"]);
  assert.deepEqual(seen, ["start p1", "end p1", "start p2", "end p2"]);
  assert.deepEqual(serialShares, [1, 1]);
  assert.deepEqual(logged, ["ran 7 0"]);
  const bad = join(tmp, "bad.js");
  writeFileSync(bad, `import fs from "node:fs";\nreturn { stoppedBecause: "x" };\n`);
  await assert.rejects(runLoop(bad, {}, async () => null, () => {}), /has an import or an export/);
  const silent = join(tmp, "silent.js");
  writeFileSync(silent, `return { tasks: [] };\n`);
  await assert.rejects(runLoop(silent, {}, async () => null, () => {}), /returned no stoppedBecause/);
});

// ---------- --result-tag (SOURCE_OF_TRUTH.md ED3, EI4) ----------
const REPO = "https://example.invalid/fixture.git";
const gitCalls = (calls: Call[], sub: string) => calls.filter((c) => c.command?.[0] === "git" && c.command.includes(sub));

test("--result-tag: the branch is cloned alone with no tags, and what the loop built is pushed to the run's own tag, not forced", () => {
  // The run is given feature/slug to clone, and the loop leaves feature/task checked out.
  const r = harness(["--task", "1.2", "--result-tag"], { branch: "feature/task" });
  assert.equal(r.status, 0, r.out);
  const id: string = r.rows[0].id;
  assert.match(id, /^\d{8}T\d{9}Z-\d+$/, "the run id, as the ledger made it");

  const clones = gitCalls(r.calls, "clone");
  assert.equal(clones.length, 1);
  assert.deepEqual(clones[0].command, ["git", "clone", "--quiet", "--single-branch", "--no-tags", "--branch", "feature/slug", "--", REPO,"/home/agent/repo"]);

  // That clone has no refs/remotes/origin/HEAD (Roadmap 9.4, U4), so the remote is asked for its default branch:
  // once, after the clone and before the first stage.
  const asked = gitCalls(r.calls, "ls-remote");
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].command, ["git", "ls-remote", "--symref", "--", REPO,"HEAD"]);
  assert.ok(r.calls.indexOf(asked[0]) > r.calls.indexOf(clones[0]) && r.calls.indexOf(asked[0]) < r.calls.indexOf(r.stages[0]));
  assert.deepEqual(gitCalls(r.calls, "symbolic-ref"), []);

  // One push, after the last stage: the branch the loop left, to refs/tags/eval-<run id>. No "+", no --force, and
  // no branch on the right side.
  assert.equal(r.stages.length, 10);
  assert.equal(r.pushes.length, 1);
  assert.deepEqual(r.pushes[0].command, ["git", "-C", "/home/agent/repo", "push", "--quiet", REPO,`refs/heads/feature/task:refs/tags/eval-${id}`]);
  assert.ok(r.calls.indexOf(r.pushes[0]) > r.calls.indexOf(r.stages.at(-1)!));
  assert.ok(r.log.includes(`] pushed tag eval-${id} at 0b89a32 to ${REPO}, from feature/task\n`), r.log);
  assert.equal(hostChecks(r.log, { branch: "feature/task", tip: "0b89a32" })[2].ok, false, "the Phase 4 exit check does not take it for a push of the branch");
  assert.equal(verbs(r.calls).at(-1), "rm");
  assert.equal(r.end!.outcome, "done");

  const help = spawnSync(process.execPath, [join(ROOT, "src", "run.ts"), "--help"], { encoding: "utf8" });
  assert.ok(help.stdout.includes("--result-tag"), help.stdout);
});

test("--result-tag: the remote's default branch is still read and still never pushed, whatever it is called", () => {
  const r = harness(["--result-tag"], { defaultBranch: "trunk", branch: "trunk", stages: NOTHING });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /nothing pushed: the loop left "trunk" checked out/);
  assert.equal(r.pushes.length, 0);
  assert.equal(gitCalls(r.calls, "ls-remote").length, 1);
});

test("--result-tag: a remote that names no default branch ends the run before any stage", () => {
  // What git prints, with exit 0, for a remote whose HEAD is detached, and for one whose HEAD names no branch.
  for (const lsRemote of ["0b89a32a42e03a1a601349000e1931d8c9c651c3\tHEAD", ""]) {
    const r = harness(["--result-tag"], { lsRemote });
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /the remote names no default branch: git ls-remote --symref printed no "ref: refs\/heads\/<name>" line for HEAD/);
    assert.deepEqual(r.stages, []);
    assert.equal(r.pushes.length, 0);
    assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
    assert.equal(r.end!.outcome, "failed");
    assert.equal(r.end!.exit, 2);
  }
});

test("--result-tag: a push that git turns down, as it does for a tag that exists, is a failed run and the sandbox is kept", () => {
  const r = harness(["--result-tag"], { pushExit: 1 });
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /git push of feature\/slug to the tag eval-\d{8}T\d{9}Z-\d+ failed in the sandbox/);
  assert.equal(r.pushes.length, 1, "it is not tried again, and not forced");
  assert.equal(r.session!.outcome, "failed");
  assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"));
});

test("without --result-tag the clone, the default-branch read and the push are what they were", () => {
  const r = harness([]);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(gitCalls(r.calls, "clone").map((c) => c.command), [["git", "clone", "--quiet", "--branch", "feature/slug", "--", REPO,"/home/agent/repo"]]);
  assert.deepEqual(gitCalls(r.calls, "symbolic-ref").map((c) => c.command), [["git", "-C", "/home/agent/repo", "symbolic-ref", "--short", "refs/remotes/origin/HEAD"]]);
  assert.deepEqual(gitCalls(r.calls, "ls-remote"), []);
  assert.deepEqual(r.pushes.map((c) => c.command), [["git", "-C", "/home/agent/repo", "push", "--quiet", REPO,"refs/heads/feature/slug:refs/heads/feature/slug"]]);
  assert.ok(r.log.includes(`] pushed feature/slug at 0b89a32 to ${REPO}\n`), r.log);
});

// ---------- --verify and --verify-gate (SOURCE_OF_TRUTH.md 7.5, ED4, ED5) ----------
type GateCall = Call & { gate?: string; verify?: string; runner?: { label: string; cwd: string; command: string[]; args: string[]; prompt: string; env?: object; timeoutMs: number } };
const VERIFY = ["--verify", "npm test", "--verify", "npm run lint"];
const ZERO_TOKENS = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
// The correctness lens blocks once, so the loop runs one fix round: a build, a fix and the end of the loop.
const ONE_FIX_ROUND = { "refute:correctness": { result: { verdict: "fail", testsRan: true, baseCheck: "fails-on-base", blocking: [{ file: "src/slug.js", line: 3, issue: "drops the apostrophe", fix: "keep it", lens: "correctness" }], advisory: [] }, then: {} } };
const gateCalls = (calls: Call[]) => (calls as GateCall[]).filter((c) => c.gate);
const gateRows = (r: { stageRows: Array<Record<string, any>> }) => r.stageRows.filter((s) => s.stage === "gate");
const entries = (row: Record<string, any>) => row.result.commands.map((c: Record<string, unknown>) => [c.command, c.exit, c.timedOut]);
/** One run with a fix round and both commands passing, made once: several tests read its ledger. */
let gatedRun: (ReturnType<typeof harness> & { runs: string }) | undefined;
const gated = () => (gatedRun ??= { ...harness(["--task", "1.2", ...VERIFY], { stages: ONE_FIX_ROUND }), runs: join(tmp, `run${n}`, "runs") });

test("--verify: the harness runs the commands itself after a build that returned ok, after a fix, and after the loop, before the push", () => {
  const r = gated();
  assert.equal(r.status, 0, r.out);

  // The ledger: three gate rows, each where its moment is. No model, and zeros where a model would have figures.
  const labels = r.stageRows.map((s) => s.label);
  assert.deepEqual(gateRows(r).map((s) => s.label), ["gate:1.2:build", "gate:1.2:fix1", "gate:1.2:end"]);
  assert.deepEqual(labels.slice(labels.indexOf("build:1.2"), labels.indexOf("build:1.2") + 3), ["build:1.2", "gate:1.2:build", "measure:1.2"]);
  assert.deepEqual(labels.slice(labels.indexOf("fix:1.2:r1"), labels.indexOf("fix:1.2:r1") + 2), ["fix:1.2:r1", "gate:1.2:fix1"]);
  assert.deepEqual(labels.slice(-2), ["close:1.2", "gate:1.2:end"]);
  for (const [i, moment] of ["build", "fix1", "end"].entries()) {
    const row = gateRows(r)[i];
    assert.deepEqual([row.phase, row.outcome, row.usd, row.turns, row.tokens, row.model, row.alias, row.effort], ["Gate", "ok", 0, 0, ZERO_TOKENS, null, null, null]);
    assert.deepEqual(Object.keys(row.result), ["ok", "moment", "head", "commands", "diff"]);
    assert.deepEqual([row.result.ok, row.result.moment, row.result.head, row.result.diff], [true, moment, "0b89a32", { files: 3, lines: 5 }]);
    assert.deepEqual(entries(row), [["npm test", 0, false], ["npm run lint", 0, false]]);
    assert.ok(row.result.commands.every((c: { ms: unknown }) => typeof c.ms === "number" && c.ms >= 0));
  }
  const at = r.rows.findIndex((x) => x.type === "stage" && x.label === "gate:1.2:end");
  assert.ok(at > 0 && at < r.rows.findIndex((x) => x.type === "session"), "the end gate's row is in the session, ahead of the session row");

  // The sandbox: each command through the stage runner, in the clone, with the 5 minute limit, and no claude.
  const gates = gateCalls(r.calls);
  assert.deepEqual(gates.map((c) => `${c.gate} ${c.verify}`), ["build", "fix1", "end"].flatMap((m) => [`gate:1.2:${m} npm test`, `gate:1.2:${m} npm run lint`]));
  for (const c of gates) {
    assert.deepEqual(c.command, ["node", "/home/agent/harness/run-stage.mjs"]);
    assert.deepEqual([c.runner!.command.slice(0, 2), c.runner!.command.slice(3)], [["bash", "-c"], ["gate", c.verify]]);
    assert.match(c.runner!.command[2], /^bash -lc "\$1"; code=\$\?; printf '\\nharness-gate-exit %s\\n' "\$code"; exit "\$code"$/);
    assert.deepEqual([c.runner!.cwd, c.runner!.args, c.runner!.prompt, c.runner!.timeoutMs, c.runner!.env], ["/home/agent/repo", [], "", 5 * 60000, undefined]);
  }
  assert.equal(r.stages.length, 14, "the stages are the loop's fourteen: a gate is not one");
  assert.ok(r.stages.every((c) => c.stage && c.doc!.args[0] === "-p"));
  const stageAt = (name: string) => r.calls.findIndex((c) => c.stage === name);
  const gateAt = (label: string) => r.calls.indexOf(gates.find((c) => c.gate === label)!);
  assert.ok(stageAt("build") < gateAt("gate:1.2:build") && gateAt("gate:1.2:build") < stageAt("measure"));
  assert.ok(stageAt("fix") < gateAt("gate:1.2:fix1") && gateAt("gate:1.2:fix1") < r.calls.findLastIndex((c) => c.stage === "refute:correctness"));
  assert.equal(r.pushes.length, 1);
  assert.ok(stageAt("close") < gateAt("gate:1.2:end") && r.calls.indexOf(gates.at(-1)!) < r.calls.indexOf(r.pushes[0]), "the end gate is after the last stage and ahead of the push");
  // The diff is counted from the commit the run cloned at.
  const diffs = gitCalls(r.calls, "diff");
  assert.equal(diffs.length, 3);
  assert.deepEqual(diffs[0].command, ["git", "-C", "/home/agent/repo", "diff", "--shortstat", "0b89a32..HEAD"]);
  // The runner a command goes through is this machine's copy, and the stage after a gate gets a copy of its own.
  const copiesIn = (from: number, to: number) => r.calls.slice(from, to).filter((c) => c.verb === "cp").length;
  assert.equal(copiesIn(stageAt("build"), gateAt("gate:1.2:build")), 4);
  assert.equal(copiesIn(gateAt("gate:1.2:build"), stageAt("measure")), 4);

  // A gate tells no stage anything and changes no figure of the run: the loop got the build's own result.
  assert.match(r.log, /  < Gate: gate:1\.2:build -> ok \(npm test: exit 0; npm run lint: exit 0\)\n/);
  assert.match(r.log, /  \. built 1\.2: 1 commits, tests pass, lint pass\n/);
  assert.match(r.log, /run finished: done, \$0\.14 reported over 14 stage\(s\)/);
  assert.deepEqual([r.session!.outcome, r.session!.usd, r.session!.turns, r.session!.stagesWithoutCost, r.end!.outcome, r.end!.usd, r.end!.stagesWithoutCost], ["ok", 0.14, 42, 0, "done", 0.14, 0]);

  const help = spawnSync(process.execPath, [join(ROOT, "src", "run.ts"), "--help"], { encoding: "utf8" });
  assert.ok(help.stdout.includes("--verify <command>") && help.stdout.includes("--verify-gate"), help.stdout);
});

test("--verify: a command that fails is recorded and nothing else changes: the next command runs, the loop goes on, the result is pushed", () => {
  const r = harness(["--task", "1.2", ...VERIFY], { verify: { "npm test": { exit: 1 } } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(gateRows(r).map((s) => `${s.label} ${s.outcome} ${s.result.ok}`), ["gate:1.2:build fail false", "gate:1.2:end fail false"]);
  for (const row of gateRows(r)) assert.deepEqual(entries(row), [["npm test", 1, false], ["npm run lint", 0, false]]);
  assert.match(r.log, /  < Gate: gate:1\.2:build -> fail \(npm test: exit 1; npm run lint: exit 0\)\n/);
  assert.deepEqual(r.stages.map((c) => c.stage).slice(3, 5), ["build", "measure"], "the loop is not told: it goes on to measure");
  assert.equal(r.stages.length, 10);
  assert.equal(r.pushes.length, 1, "without --verify-gate a gate only records");
  assert.deepEqual([r.session!.outcome, r.end!.outcome, r.end!.exit], ["ok", "done", 0]);
  assert.equal(verbs(r.calls).at(-1), "rm");
});

test("--verify: a command stopped at its limit reads timedOut, and one that sbx never answered for has no exit code: unknown is not zero", () => {
  // npm test is stopped by the stage runner at 5 minutes, which ends with 124 and its own line on stderr.
  const stopped = harness(["--task", "1.2", ...VERIFY], { verify: { "npm test": { stopped: true } } });
  assert.equal(stopped.status, 0, stopped.out);
  assert.deepEqual(entries(gateRows(stopped)[0]), [["npm test", 124, true], ["npm run lint", 0, false]]);
  assert.deepEqual([gateRows(stopped)[0].outcome, gateRows(stopped)[0].result.ok], ["fail", false]);
  assert.match(stopped.log, /  < Gate: gate:1\.2:build -> fail \(npm test: stopped at its limit; npm run lint: exit 0\)\n/);
  assert.equal(stopped.pushes.length, 1, "the run goes on");

  // sbx exec ends by itself, with 1 and then with 0, and the command's wrapper never printed its last line. Neither
  // code is taken for the command's. git gives no diff either.
  for (const exit of [1, 0, 124]) {
    const r = harness(["--task", "1.2", ...VERIFY], { verify: { "npm run lint": { silent: true, exit } }, diffExit: 1 });
    assert.equal(r.status, 0, r.out);
    for (const row of gateRows(r)) {
      assert.deepEqual(entries(row), [["npm test", 0, false], ["npm run lint", null, false]], `sbx exec ended with ${exit}`);
      assert.deepEqual([row.outcome, row.result.ok, row.result.diff, row.result.head], ["fail", false, null, "0b89a32"]);
    }
    assert.match(r.log, /  < Gate: gate:1\.2:end -> fail \(npm test: exit 0; npm run lint: no exit code\)\n/);
    assert.equal(r.pushes.length, 1, "the run goes on");
  }
  // No change since the clone: git prints nothing, and that is a diff of 0, not an unknown one.
  const same = harness(["--verify", "npm test"], { stages: NOTHING, shortstat: "" });
  assert.deepEqual(gateRows(same).map((s) => s.result.diff), [{ files: 0, lines: 0 }]);
});

test("--verify: no gate after a build that did not return ok; a fix that came back with nothing still gets one; the end gate runs whatever the loop built", () => {
  const blocked = harness(["--task", "1.2", ...VERIFY], { stages: { build: { result: { ok: false, commits: [], testsPassed: false, lintPassed: false, deviations: [], blockedReason: "no npm" } } } });
  assert.equal(blocked.status, 0, blocked.out);
  assert.deepEqual(gateRows(blocked).map((s) => s.label), ["gate:1.2:end"]);

  const noFix = harness(["--task", "1.2", ...VERIFY], { stages: { ...ONE_FIX_ROUND, fix: { noStructured: true } } });
  assert.equal(noFix.status, 0, noFix.out);
  assert.match(noFix.log, /fix stage returned nothing in round 1; re-refuting the tree as it is/);
  assert.deepEqual(gateRows(noFix).map((s) => s.label), ["gate:1.2:build", "gate:1.2:fix1", "gate:1.2:end"]);

  // The planner picked no row. The end gate still runs; its label takes the --task, and has no task part without one.
  const named = harness(["--task", "9.9", "--verify", "npm test"], { stages: NOTHING });
  assert.deepEqual(gateRows(named).map((s) => `${s.label} ${s.result.moment}`), ["gate:9.9:end end"]);
  const unnamed = harness(["--verify", "npm test"], { stages: NOTHING });
  assert.equal(unnamed.status, 0, unnamed.out);
  assert.deepEqual(gateRows(unnamed).map((s) => `${s.label} ${s.result.moment}`), ["gate:end end"]);
});

test("--verify-gate: an end gate that is not ok stops the push to the tag and the push to the branch, and the run ends failed", () => {
  // npm test passes after the build and fails after the loop.
  const scenario = { verify: { "npm test": { then: { exit: 1 } } } };
  for (const arm of [[], ["--result-tag"]]) {
    const r = harness(["--task", "1.2", ...VERIFY, "--verify-gate", ...arm], scenario);
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(gateRows(r).map((s) => `${s.label} ${s.outcome}`), ["gate:1.2:build ok", "gate:1.2:end fail"]);
    assert.equal(r.pushes.length, 0, `no push with ${arm.join(" ") || "no --result-tag"}`);
    assert.deepEqual(gitCalls(r.calls, "push"), [], "no push of any kind, not even one after a stage (SoT PI2)");
    assert.match(r.out, /nothing pushed: --verify-gate is set and the gate after the loop is not ok \(npm test: exit 1\)/);
    assert.doesNotMatch(r.log, /\] pushed /);
    assert.deepEqual([r.session!.outcome, r.end!.outcome, r.end!.exit], ["failed", "failed", 1]);
    assert.ok(verbs(r.calls).includes("stop") && !verbs(r.calls).includes("rm"), "the sandbox is kept, like any run that pushed nothing");

    // The same run without --verify-gate pushes: the gate only recorded.
    const recorded = harness(["--task", "1.2", ...VERIFY, ...arm], scenario);
    assert.equal(recorded.status, 0, recorded.out);
    assert.deepEqual(gateRows(recorded).map((s) => s.outcome), ["ok", "fail"]);
    assert.equal(recorded.pushes.length, 1);
    assert.match(recorded.pushes[0].command!.at(-1)!, arm.length ? /^refs\/heads\/feature\/slug:refs\/tags\/eval-/ : /^refs\/heads\/feature\/slug:refs\/heads\/feature\/slug$/);
  }
});

test("--verify-gate: an end gate with no exit code is not ok either; one that is ok lets the push through", () => {
  const unread = harness(["--task", "1.2", ...VERIFY, "--verify-gate", "--result-tag"], { verify: { "npm run lint": { then: { silent: true, exit: 0 } } } });
  assert.equal(unread.status, 1, unread.out);
  assert.equal(unread.pushes.length, 0);
  assert.match(unread.out, /nothing pushed: --verify-gate is set and the gate after the loop is not ok \(npm run lint: no exit code\)/);

  for (const arm of [[], ["--result-tag"]]) {
    const r = harness(["--task", "1.2", ...VERIFY, "--verify-gate", ...arm]);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(gateRows(r).map((s) => s.outcome), ["ok", "ok"]);
    assert.equal(r.pushes.length, 1);
    assert.equal(r.end!.outcome, "done");
  }
});

test("--verify and --verify-gate that cannot give a gate are bad arguments: nothing is opened and nothing is started", () => {
  for (const [flags, said] of [[["--verify-gate"], /--verify-gate needs a --verify <command>/], [["--verify"], /--verify takes a command/], [["--verify", " "], /--verify takes a command/]] as const) {
    const r = harness([...flags]);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, said);
    assert.deepEqual([r.rows, r.calls], [[], []]);
  }
});

test("a run without --verify has no gate: no row, no command, no copy more than before", () => {
  const r = harness(["--task", "1.2"], { stages: ONE_FIX_ROUND });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(gateRows(r), []);
  assert.deepEqual(gateCalls(r.calls), []);
  assert.deepEqual(gitCalls(r.calls, "diff"), []);
  assert.equal(r.stageRows.length, 14);
  // Four folders are copied before each stage that starts alone or first: 14 stages, of which the four lenses of
  // the first refute round share one copy and the three of the second share another. The plan runs on the copy
  // made at setup.
  assert.equal(r.calls.filter((c) => c.verb === "cp").length, 4 * (14 - 3 - 2));
  assert.equal(gated().calls.filter((c) => c.verb === "cp").length, 4 * (14 - 3 - 2 + 3), "with --verify: one more copy for each of the three gates");
});

// ---------- U7 and R9: what reads a ledger that has gate rows (ARCHITECTURE_ROADMAP.md 9.4, 11.5) ----------
test("U7: ledger.mjs report reads a ledger with gate rows: a gate line among the stages, and no cost marked as missing", () => {
  const report = (dir: string) => spawnSync(process.execPath, [join(PLUGIN, "scripts", "ledger.mjs"), "report", join(dir, readdirSync(dir).find((f) => f.endsWith(".jsonl"))!)], { encoding: "utf8" });
  const cells = (text: string, stage: string) => text.split("\n").find((l) => l.trim().startsWith(`${stage} `))?.trim().split(/\s+/);
  const ok = report(gated().runs);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^ledger report: 1 run\(s\), 1 session\(s\), 17 stage\(s\) in 1 file\(s\)\nreported cost: \$0\.14 over 1 session\(s\)\n/);
  // stage, n, ok, fail, disputed, empty, died, cut, median, out tok, in tok, cost. The median is the time the
  // gates took on this machine, rounded to a second: 0:00 or 0:01 here, so only its shape is checked.
  const gateLine = cells(ok.stdout, "gate") ?? [];
  assert.deepEqual(gateLine.filter((_, i) => i !== 8), ["gate", "3", "3", ".", ".", ".", ".", ".", "0", "0", "$0.00"]);
  assert.match(gateLine[8], /^\d+:\d\d$/);
  assert.ok(!ok.stdout.includes("+?") && !ok.stdout.includes("misses"), ok.stdout);
  assert.match(ok.stdout, /Sessions that did not end "ok": 0 of 1/);

  // A run that --verify-gate ended: the report puts the failed session at the gate.
  harness(["--task", "1.2", ...VERIFY, "--verify-gate"], { verify: { "npm test": { then: { exit: 1 } } } });
  const failed = report(join(tmp, `run${n}`, "runs"));
  assert.equal(failed.status, 0, failed.stderr);
  assert.deepEqual(cells(failed.stdout, "gate")?.slice(0, 4), ["gate", "2", "1", "1"]);
  assert.match(failed.stdout, /session 1 task 1\.2: failed at gate:1\.2:end \(fail\) - nothing pushed: --verify-gate is set/);
});

test("R9: the Phase 4 exit check leaves gate rows out, and passes its stage checks on a run that has them", async () => {
  const { modelStages } = await import("./exit-facts.mjs");
  const rows = gated().stageRows;
  const isOwnProcess = (s: Record<string, any>) => typeof s.usd === "number" && s.model && s.durationMs >= 0; // test/exit-check.mjs, section 1
  assert.equal(rows.every(isOwnProcess), false, "a gate row has no model");
  assert.deepEqual(modelStages(rows).map((s: { label: string }) => s.label), rows.filter((s) => s.stage !== "gate").map((s) => s.label));
  assert.equal(modelStages(rows).length, 14);
  assert.ok(modelStages(rows).every(isOwnProcess));

  // The script itself, on that run's ledger and log. The remote is a stand-in with nothing built in it, so only
  // the first section, the one read off the run's own record, is looked at.
  const dir = join(tmp, "exit-gates");
  const origin = join(dir, "origin");
  mkdirSync(origin, { recursive: true });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
  writeFileSync(env.GIT_CONFIG_GLOBAL, "");
  writeFileSync(join(origin, "TODO_WORKFLOW.md"), "| 1.2 | Fix slugify | SoT 2 | [ ] | feature/slug |\n");
  for (const args of [["init", "-q", "-b", "feature/slug"], ["add", "-A"], ["commit", "-q", "-m", "fixture"], ["tag", "claude-code-run-1.2"]]) assert.equal(spawnSync("git", args, { cwd: origin, env, encoding: "utf8" }).status, 0);
  const checked = spawnSync(process.execPath, [join(HERE, "exit-check.mjs"), "--runs", gated().runs, "--repo", origin], { env, encoding: "utf8", timeout: 120000 });
  const first = checked.stdout.slice(checked.stdout.indexOf("\n1. "), checked.stdout.indexOf("\n2. "));
  assert.ok(first.includes("  ok   every one of the 14 stages was its own claude -p process"), checked.stdout + checked.stderr);
  assert.equal(first.split("\n").filter((l) => l.startsWith("  ok   ")).length, 14, first);
  assert.ok(!first.includes("  FAIL"), first);
});

// ---------- Part C: task profiles (SOURCE_OF_TRUTH.md PS1 to PS7, proposed) ----------
type Span = { label: string; from: number; to: number };
/** Each stage process's start and end, from a run whose scenario has timeline: true. */
function spans(r: ReturnType<typeof harness>): Span[] {
  const ends = r.calls.filter((c) => c.verb === "stage-end") as unknown as Array<{ label: string; t: number }>;
  return r.stages.map((c) => {
    const label = c.doc!.label as unknown as string;
    const end = ends.find((e) => e.label === label && e.t >= (c as unknown as { t: number }).t);
    return { label, from: (c as unknown as { t: number }).t, to: end ? end.t : Number.POSITIVE_INFINITY };
  });
}
const overlaps = (s: Span[]) => s.flatMap((a, i) => s.slice(i + 1).filter((b) => a.from < b.to && b.from < a.to).map((b) => `${a.label} with ${b.label}`));
const LENS_SLEEP = { timeline: true, stages: { refute: { sleepMs: 400 } } };

test("C: by default one stage runs at a time, each gets all that is left of the cap, and the loop is given the harness's own options", () => {
  const r = harness(["--task", "1.2", "--max-cost", "100", "--profile", "engine"], LENS_SLEEP, { today: false });
  assert.equal(r.status, 0, r.out);
  const lenses = r.stages.filter((c) => c.stage!.startsWith("refute:"));
  assert.ok(lenses.length >= 2, `the engine row ran its lenses: ${r.stages.map((c) => c.stage).join(", ")}`);
  assert.deepEqual(overlaps(spans(r)), [], "no two stage processes overlap");
  // A serial stage's share is 1: no lens gets a quarter of what is left.
  for (const c of r.stages) assert.equal(Number(arg(c, "--max-budget-usd")) > 90, true, `${c.doc!.label as unknown as string} got the whole remaining budget`);
  // The plugin's scripts are in the sandbox.
  assert.ok(r.calls.some((c) => c.verb === "cp" && c.argv[1].endsWith(":/home/agent/plugin/scripts")));
  assert.match(r.log, /one stage at a time/);
});

test("C: --parallel-lenses runs the lenses side by side again, and they split the cap", () => {
  const r = harness(["--task", "1.2", "--max-cost", "100", "--profile", "engine", "--parallel-lenses"], LENS_SLEEP, { today: false });
  assert.equal(r.status, 0, r.out);
  const found = overlaps(spans(r));
  assert.ok(found.length > 0 && found.every((o) => /^refute:.* with refute:/.test(o)), `only lenses overlap: ${found.join("; ")}`);
  for (const c of r.stages.filter((s) => s.stage!.startsWith("refute:"))) assert.ok(Number(arg(c, "--max-budget-usd")) < 30, "four lenses split what is left");
});

test("C: the eval's runs carry --parallel-lenses, --profile engine and --no-gate, so its baseline is the run from before profiles", () => {
  assert.deepEqual([...EVAL_RUN_FLAGS], ["--result-tag", "--parallel-lenses", "--profile", "engine", "--no-gate"]);
  // A reading that would stop a gated run: --no-gate neither asks the gate nor reads the window.
  const r = harness(["--task", "1.2", ...EVAL_RUN_FLAGS], LENS_SLEEP, { today: false, usage: { source: "api", fiveHour: 99 } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.stages.slice(0, 5).map((c) => c.stage), ["plan", "scout", "spec", "build", "measure"]);
  assert.deepEqual([arg(r.stages[0], "--model"), arg(r.stages[0], "--effort")], ["fable", "high"]);
  assert.ok(overlaps(spans(r)).length > 0, "the lenses ran side by side");
  assert.equal(r.allPushes.length, 1, "one push, the tag at the end");
});

test("C: --profile reaches the loop: a mechanical row gets the light build prompt, with the affected-tests script at its sandbox path", () => {
  const r = harness(["--task", "1.2", "--profile", "mechanical"], {}, { today: false });
  assert.equal(r.status, 0, r.out);
  const order = r.stages.map((c) => c.stage);
  assert.ok(!order.includes("scout") && !order.includes("spec"), `no scout or spec on a light row: ${order.join(", ")}`);
  const build = r.stages.find((c) => c.stage === "build")!;
  assert.deepEqual([arg(build, "--model"), arg(build, "--effort")], ["opus", "medium"]);
  assert.match(build.doc!.prompt, /Light profile "mechanical"/);
  assert.ok(build.doc!.prompt.includes('node "/home/agent/plugin/scripts/affected-tests.mjs" --base'), "pluginRoot is the plugin's path in the sandbox");
  // pushEachStage is false: the stages are told not to push; the harness does.
  assert.match(build.doc!.prompt, /Do not push\./);
  assert.doesNotMatch(build.doc!.prompt, /git push -u origin/);
  const bad = harness(["--task", "1.2", "--profile", "light"], {}, { today: false });
  assert.equal(bad.status, 2);
  assert.match(bad.out, /--profile takes one of auto, engine, mechanical, docs, fix, got "light"/);
  assert.equal(bad.calls.length, 0, "nothing is started");
});

test("C: after each stage that ended ok the branch is pushed, by the push the run ends with; never with --result-tag, never a protected branch", () => {
  const r = harness(["--task", "1.2"], {}, { today: false });
  assert.equal(r.status, 0, r.out);
  // No --profile: the loop's own default, auto, plans on its tier.
  assert.deepEqual([arg(r.stages[0], "--model"), arg(r.stages[0], "--effort")], ["sonnet", "low"]);
  const ok = r.stageRows.filter((x) => x.outcome === "ok").length;
  assert.ok(ok >= 4);
  assert.equal(r.stagePushes.length, ok, "one push after each ok stage");
  for (const p of r.allPushes) assert.deepEqual(p.command, ["git", "-C", "/home/agent/repo", "push", "--quiet", "https://example.invalid/fixture.git", "refs/heads/feature/slug:refs/heads/feature/slug"]);
  // Each push comes after the stage it follows, ahead of the next stage.
  const firstPush = r.calls.indexOf(r.stagePushes[0]);
  assert.ok(firstPush > r.calls.indexOf(r.stages[0]) && firstPush < r.calls.indexOf(r.stages[1]));

  const tagged = harness(["--task", "1.2", "--result-tag"], {}, { today: false });
  assert.equal(tagged.status, 0, tagged.out);
  assert.equal(tagged.allPushes.length, 1);
  assert.match(tagged.allPushes[0].command!.at(-1)!, /^refs\/heads\/feature\/slug:refs\/tags\/eval-/);

  const onMain = harness(["--task", "1.2"], { branch: "main" }, { today: false });
  assert.equal(onMain.allPushes.length, 0, "main is never pushed, after a stage or at the end");
});

test("C: a push after a stage that fails is logged and the run goes on", () => {
  const r = harness(["--task", "1.2", "--profile", "engine"], { pushExit: 1 }, { today: false });
  assert.match(r.log, /\^ push after plan failed \(exit 1\), the run goes on/);
  assert.ok(r.stages.some((c) => c.stage === "close"), "the loop ran to close");
  assert.equal(r.status, 2, "the push at the end still fails the run, as before");
});

test("C: a run a usage limit ended names the branch that holds its work and the command that resumes it", () => {
  const limit = { subtype: "error_during_execution", text: "You've hit your usage limit", exit: 1 };
  const r = harness(["--task", "1.2", "--profile", "engine", "--max-cost", "50", "--setup", "echo two words"], { stages: { measure: limit } }, { today: false });
  assert.equal(r.status, 1, r.out);
  const last = r.log.trim().split("\n").at(-1)!;
  assert.match(last, /run finished: failed, .*; the work is on feature\/slug; resume: node /);
  const cmd = last.slice(last.indexOf("resume: ") + 8);
  assert.match(cmd, / --branch feature\/slug --task 1\.2$/);
  assert.equal(cmd.match(/--branch /g)!.length, 1, "the old --branch is replaced");
  for (const kept of ["--profile engine", "--max-cost 50", '--setup "echo two words"', "--repo https://example.invalid/fixture.git"]) assert.ok(cmd.includes(kept), `${kept} is kept: ${cmd}`);

  // A limit before any push leaves nothing on the remote to resume from, so no command is offered.
  const early = harness(["--task", "1.2", "--profile", "engine"], { stages: { plan: limit } }, { today: false });
  assert.equal(early.status, 1);
  assert.doesNotMatch(early.log, /resume:/);
  // A run that ended well offers none either.
  const well = harness(["--task", "1.2"], {}, { today: false });
  assert.doesNotMatch(well.log, /resume:/);

  // The line before the last counts the rows closed, for the watchdog: none in the run cut at measure, one here.
  assert.match(r.log.trim().split("\n").at(-2)!, /^\[[^\]]+\] rows closed: 0$/);
  assert.match(well.log.trim().split("\n").at(-2)!, /^\[[^\]]+\] rows closed: 1$/);
  const unclosed = harness(["--task", "1.2"], { stages: { close: { result: { ok: false, commit: null } } } }, { today: false });
  assert.match(unclosed.log, /^\[[^\]]+\] rows closed: 0$/m, "a close that came back not ok closed nothing");
});

test("C: --branch resumes a row: the clone starts from the pushed branch and the stages recorded in .build-loop are not run again", () => {
  const plan = { taskId: "1.2", taskRow: "| 1.2 | Fix slugify | SoT 2 | [IN PROGRESS] | feature/slug |", branch: "feature/slug", baseCommit: "0b89a32", docsToRead: [], leftForThisTask: [], commands: { test: "npm test", lint: "npm run lint" }, resuming: true, completedStages: ["plan", "scout", "spec", "build"], artifacts: { spec: ".build-loop/1.2/spec.md" }, storedProfile: "engine", escalated: null, stopReason: null, staleBlocked: null };
  const r = harness(["--task", "1.2"], { stages: { plan: { result: plan } } }, { today: false });
  assert.equal(r.status, 0, r.out);
  const clone = r.calls.find((c) => c.command?.includes("clone"))!;
  assert.deepEqual(clone.command!.slice(clone.command!.indexOf("--branch"), clone.command!.indexOf("--branch") + 2), ["--branch", "feature/slug"]);
  const order = r.stages.map((c) => c.stage!);
  assert.equal(order[0], "plan");
  for (const s of ["scout", "spec", "build"]) assert.ok(!order.includes(s), `${s} is recorded complete and not run again: ${order.join(", ")}`);
  assert.ok(order.includes("measure") && order.at(-1) === "close");
});

test("C: --verify after the batch fix: a gate that names no row", () => {
  // A mechanical row is closed, then reviewed in the batch at the end; a blocking finding sends it to the one fix stage.
  const finding = { file: "src/slug.js", line: 3, issue: "x", fix: "y", taskId: "1.2", evidence: "e" };
  const review = { verdict: "fail", blocking: [finding], advisory: [] };
  const r = harness(["--task", "1.2", "--profile", "mechanical", "--verify", "npm test"], { stages: { review: { result: review }, fix: { result: { fixed: ["src/slug.js:3"], notFixed: [], commits: ["5a1c0de"], testsPassed: true } } } }, { today: false });
  const labels = r.stageRows.map((x) => x.label);
  assert.ok(labels.includes("fix:batch:r1"), `the batch fix ran: ${labels.join(", ")}`);
  assert.ok(labels.includes("gate:batch-fix1"), `its gate: ${labels.join(", ")}`);
  assert.ok(!labels.some((l: string) => /^gate:batch:/.test(l)), "no gate takes batch for a row id");
  const g = r.stageRows.find((x) => x.label === "gate:batch-fix1")!;
  assert.equal(g.result.moment, "batch-fix1");
});

test("C: the usage gate: a window with no room exits 3 before any sandbox or ledger; unknown starts with a line", () => {
  const full = harness(["--task", "1.2", "--profile", "mechanical"], {}, { today: false, usage: { source: "api", fiveHour: 96, resetsAt: "2026-12-14T18:00:00Z" } });
  assert.equal(full.status, 3, full.out);
  assert.match(full.out, /gate wait: window 96% \+ 1 row\(s\) of mechanical: estimate 5%/);
  assert.equal(full.calls.length, 0, "no sbx call");
  assert.equal(full.rows.length, 0, "no ledger");
  assert.equal(full.sessions.length, 0, "no session row");

  const edge = harness(["--task", "1.2", "--profile", "mechanical"], {}, { today: false, usage: { source: "api", fiveHour: 95 } });
  assert.equal(edge.status, 0, edge.out);
  assert.match(edge.out, /gate ok: window 95%/);

  const unknown = harness(["--task", "1.2"], {}, { today: false });
  assert.equal(unknown.status, 0, unknown.out);
  assert.match(unknown.out, /gate unknown: no usage reading \(test\); 1 row\(s\) of auto: estimate 25%/);
});

test("C: each run writes one session row: its rows, profile, cost, outcome, the window before and after, and where it resumed from", () => {
  const r = harness(["--task", "1.2", "--profile", "engine"], { cost: 0.01 }, { today: false, usage: { source: "api", fiveHour: 40 }, env: { HARNESS_RESUMED_FROM: "20261214T000000000Z-1" } });
  assert.equal(r.status, 0, r.out);
  assert.equal(r.sessions.length, 2, "a header and one row");
  const [head, row] = r.sessions;
  const at = (c: string) => row[head.indexOf(c)];
  assert.deepEqual(head, ["start", "end", "run_id", "repo", "tasks", "profile", "build", "window_before", "window_after", "window_delta", "cost_usd", "minutes", "outcome", "resumed_from"]);
  assert.equal(at("run_id"), r.end!.runId ?? at("run_id"));
  assert.equal(at("tasks"), "1.2");
  assert.equal(at("profile"), "engine");
  assert.equal(at("build"), "opus/default", "an engine build runs on opus");
  assert.deepEqual([at("window_before"), at("window_after"), at("window_delta")], ["40", "40", "0"]);
  assert.equal(at("outcome"), "done");
  assert.equal(at("resumed_from"), "20261214T000000000Z-1");
  assert.ok(Number(at("cost_usd")) > 0);

  const limit = { subtype: "error_during_execution", text: "You've hit your usage limit", exit: 1 };
  const cut = harness(["--task", "1.2", "--profile", "engine"], { stages: { measure: limit } }, { today: false });
  assert.equal(cut.status, 1);
  const h = cut.sessions[0];
  assert.equal(cut.sessions[1][h.indexOf("outcome")], "limit");
  assert.equal(cut.sessions[1][h.indexOf("window_before")], "", "no reading, no number");

  const capped = harness(["--task", "1.2", "--profile", "engine", "--max-cost", "0.01"], { cost: 0.05 }, { today: false });
  assert.equal(capped.status, 4, capped.out);
  assert.equal(capped.sessions[1][capped.sessions[0].indexOf("outcome")], "cap");
});

// ---------- the verify stage of the build loop (alon-skills 3.4.0): the target repo's own verify skill ----------
// The harness holds no list of stages: the loop script asks for this one like any other. These tests pin what the
// harness does with it: its process, its ledger row, its push, and what a failed one leaves behind.
const VERIFY_PLAN = { taskId: "1.2", taskRow: "| 1.2 | Fix slugify | SoT 2 | [ ] | feature/slug |", branch: "feature/slug", baseCommit: "0b89a32", docsToRead: [], leftForThisTask: [], commands: { test: "npm test", lint: "npm run lint" }, resuming: false, stopReason: null, staleBlocked: null, verifySkill: ".claude/skills/verify/SKILL.md" };
const VERIFY_PASS = { verdict: "pass", ran: ["opened the page: the slug is don-t-stop"], failures: [], skipped: [] };
const VERIFY_FAIL = { verdict: "fail", ran: ["opened the page"], failures: ["opened the page, expected don-t-stop, saw don't-stop"], skipped: [] };

test("the verify stage: its own claude process after the last review and before the close, a ledger row, a push, and no gate of its own", () => {
  for (const [profile, before] of [["engine", "refute"], ["mechanical", "measure"]]) {
    const r = harness(["--task", "1.2", "--profile", profile, "--verify", "npm test"], { stages: { plan: { result: VERIFY_PLAN }, verify: { result: VERIFY_PASS } } }, { today: false });
    assert.equal(r.status, 0, r.out);
    const i = r.stages.findIndex((c) => c.stage === "verify");
    assert.ok(i > 0, `${profile}: a verify stage ran: ${r.stages.map((c) => c.stage).join(", ")}`);
    assert.equal(r.stages.filter((c) => c.stage === "verify").length, 1);
    assert.equal(r.stages[i - 1].stage!.split(":")[0], before, profile);
    assert.equal(r.stages[i + 1].stage, "close", profile);
    const c = r.stages[i];
    assert.deepEqual([arg(c, "--model"), arg(c, "--effort")], ["sonnet", "medium"], "the loop's verify tier, not the harness's flat build model");
    assert.equal(arg(c, "--settings"), "/home/agent/harness/stage-settings.json");
    assert.ok(JSON.parse(arg(c, "--json-schema")).required.includes("verdict"));
    assert.deepEqual([c.doc!.env.ALON_SKILLS_GUARD, c.doc!.env.ALON_SKILLS_STAGE], ["1", "verify"]);
    const row = r.stageRows.find((s) => s.stage === "verify")!;
    assert.deepEqual([row.label, row.phase, row.outcome, row.usd], ["verify:1.2", "Verify", "ok", 0.01]);
    assert.match(r.log, /\^ push after verify:1\.2: feature\/slug sent to /);
    // The gate is the harness's own check of the code; a verify stage changes none, so it gets no gate.
    assert.deepEqual(r.stageRows.filter((s) => s.stage === "gate").map((s) => s.label), ["gate:1.2:build", "gate:1.2:end"]);
    assert.equal(r.session!.outcome, "ok");
    assert.match(r.log, /rows closed: 1$/m);
  }
});

test("a failed verify blocks the row: its close says so, the next row is not started, and the branch still leaves the sandbox", () => {
  const r = harness(["--tasks", "2", "--profile", "engine"], { stages: { plan: { result: VERIFY_PLAN }, verify: { result: VERIFY_FAIL } } }, { today: false });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.stages.slice(-2).map((c) => c.stage), ["verify", "close"]);
  assert.equal(r.stages.filter((c) => c.stage === "plan").length, 1, "row two of --tasks 2 is not planned");
  assert.match(r.stages.at(-1)!.doc!.prompt, /\[BLOCKED\][^\n]*verify failed: opened the page, expected don-t-stop/);
  assert.equal(r.stageRows.find((s) => s.stage === "verify")!.outcome, "fail");
  assert.doesNotMatch(r.log, /push after verify/, "a push follows only a stage that ended ok");
  assert.equal(r.pushes.length, 1, "the blocked row and its state are pushed at the end, for a resume");
  assert.equal(r.session!.outcome, "stopped");
  assert.match(r.session!.reason, /^verify failed: opened the page.* on 1\.2$/);
  assert.equal(r.end!.outcome, "done");
});

test("a verify that says pass without a check, and one that returns nothing twice, do not pass the row", () => {
  const idle = harness(["--task", "1.2"], { stages: { plan: { result: VERIFY_PLAN }, verify: { result: { ...VERIFY_PASS, ran: [] } } } });
  assert.equal(idle.stageRows.find((s) => s.stage === "verify")!.outcome, "fail");
  assert.match(idle.session!.reason, /^verify failed: no check of the verify skill ran on 1\.2/);

  const silent = harness(["--task", "1.2"], { stages: { plan: { result: VERIFY_PLAN }, verify: { noStructured: true } } });
  assert.deepEqual(silent.stageRows.filter((s) => s.stage === "verify").map((s) => s.outcome), ["died", "died"], "the loop's one retry");
  assert.match(silent.session!.reason, /^verify failed: the verify stage returned nothing on 1\.2/);
});

test("--branch resumes a row whose verify failed: it is built and measured again with the failure in the prompt, then verified", () => {
  const plan = { ...VERIFY_PLAN, resuming: true, completedStages: ["plan", "scout", "spec", "build", "measure", "verify"], artifacts: { spec: ".build-loop/1.2/spec.md", verifyFailures: VERIFY_FAIL.failures }, storedProfile: "engine", escalated: null };
  const r = harness(["--task", "1.2"], { stages: { plan: { result: plan }, verify: { result: VERIFY_PASS } } }, { today: false });
  assert.equal(r.status, 0, r.out);
  const order = r.stages.map((c) => c.stage!.split(":")[0]);
  assert.deepEqual([...new Set(order)], ["plan", "build", "measure", "refute", "verify", "close"]);
  assert.match(r.stages.find((c) => c.stage === "build")!.doc!.prompt, /expected don-t-stop, saw don't-stop/);
  assert.equal(r.session!.outcome, "ok");
});

test("a harness ledger is one alon-skills' improve can read: the same stop on two rows is a repeated problem", () => {
  // improve reads <repo>/.claude/scratch/build-loop/runs. With no gh on PATH, collect makes no call out.
  const repo = join(tmp, "improve-repo");
  const dir = join(repo, ".claude", "scratch", "build-loop", "runs");
  mkdirSync(dir, { recursive: true });
  for (const taskId of ["1.2", "1.3"]) {
    const r = harness(["--task", taskId], { stages: { plan: { result: { ...VERIFY_PLAN, taskId } }, verify: { result: VERIFY_FAIL } } });
    writeFileSync(join(dir, `${r.rows[0].id}.jsonl`), r.rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
  }
  const empty = join(tmp, "empty-path");
  mkdirSync(empty, { recursive: true });
  const c = spawnSync(process.execPath, [join(PLUGIN, "scripts", "improve.mjs"), "collect", "--repo", repo, "--no-transcripts"], { encoding: "utf8", timeout: 60000, env: { ...process.env, PATH: empty, Path: empty } });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  const found = JSON.parse(c.stdout).candidates;
  assert.deepEqual(found.map((x: any) => [x.problem, x.seen.length]), [["loop:verify-failed", 2]]);
  assert.match(found[0].seen[0].quote, /verify failed: opened the page/);
});

// ---------- the stage settings, a limit by another name, and what a stopped sandbox still holds ----------
test("every stage's settings: no attribution, and the auto-compact window of the host", () => {
  const settings = JSON.parse(readFileSync(join(ROOT, "vm", "stage-settings.json"), "utf8"));
  assert.deepEqual(settings.attribution, { commit: "", pr: "", sessionUrl: false });
  // Environment values in a settings file are strings.
  assert.equal(settings.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, "300000");
  const r = harness(["--task", "1.2"]);
  const copy = r.calls.find((c) => c.verb === "cp" && c.argv[1].endsWith(":/home/agent/harness"))!;
  assert.equal(resolve(copy.argv[0]), join(ROOT, "vm"), "the folder that holds the file is the one copied in");
});

test("a limit claude names another way still ends the run as a limit, not as a stage that returned nothing", () => {
  for (const text of ["You've hit your weekly limit · resets Mon 9am", "You've hit your Opus limit", "You've hit your limit"]) {
    const r = harness([], { stages: { spec: { subtype: "error_during_execution", text } } });
    assert.equal(r.status, 1, `${text}\n${r.out}`);
    assert.equal(r.session!.outcome, "limit", text);
    assert.equal(r.stages.at(-1)!.stage, "spec", "no close stage writes the row off as blocked");
  }
});

test("a stopped sandbox: the log says nothing was pushed only when nothing was", () => {
  const limit = { subtype: "error_during_execution", text: "You've hit your usage limit", exit: 1 };
  const line = (r: { log: string }) => r.log.split("\n").find((l) => / stopped, not removed: /.test(l)) ?? "";
  assert.match(line(harness(["--task", "1.2"], { stages: { plan: limit } })), /not removed: nothing was pushed, so what the stages left is still in it\. Look with "sbx exec /);
  const late = line(harness(["--task", "1.2"], { stages: { measure: limit } }));
  assert.doesNotMatch(late, /nothing was pushed/);
  assert.match(late, /not removed: feature\/slug was pushed after a stage, and anything later is only in it\. Look with "sbx exec /);
});
