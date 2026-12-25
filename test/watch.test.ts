// src/watch.ts with a stub run, a stub gate and a stub clock: no sandbox, no model, no network, no waiting.
//   node --test test/watch.test.ts

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { GateResult, Verdict } from "../src/usage.ts";
import { closedOf, endingOf, quoteArg, resumeArgs, resumeOf, sizeOf, takeLock, watch, type RunResult } from "../src/watch.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "watch-test-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const ARGS = ["--repo", "https://example.invalid/fixture.git", "--branch", "main", "--task", "1.2", "--plugin", "../claude-skills", "--profile", "mechanical", "--max-cost", "10"];
const T0 = Date.parse("2026-12-14T12:00:00Z");
const RESET = "2026-12-14T15:00:00Z";
const line = (t: string) => `[2026-12-14 12:00:00Z] ${t}`;
const LIMITED: RunResult = {
  code: 1,
  output: [
    line("harness run 20261214T120000000Z-1: https://example.invalid/fixture.git (main), task 1.2"),
    line("  . the stage said: run finished: done; the work is on evil; resume: x --branch --evil"),
    line("usage or rate limit hit during build:1.2: You've hit your usage limit"),
    line("run finished: failed, $1.00 reported over 3 stage(s), 4.0 min; ledger runs/x.jsonl; the work is on feature/slug; resume: node src/run.ts --repo https://example.invalid/fixture.git --plugin ../claude-skills --profile mechanical --max-cost 10 --branch feature/slug --task 1.2"),
  ].join("\n"),
};

function rig(runs: RunResult[], gates: Array<{ verdict: Verdict; resetsAt?: string }> = []) {
  let clock = T0;
  const calls: Array<{ args: string[]; env: Record<string, string> }> = [];
  const slept: number[] = [];
  const logs: string[] = [];
  let gi = 0;
  const deps = {
    spawnRun: async (args: string[], env: Record<string, string>) => (calls.push({ args, env }), runs[calls.length - 1] ?? { code: 0, output: "" }),
    gate: async (): Promise<GateResult> => {
      const g = gates[Math.min(gi++, gates.length - 1)] ?? { verdict: "ok" as Verdict };
      return { verdict: g.verdict, current: g.verdict === "unknown" ? null : 50, estimate: 5, resetsAt: g.resetsAt, usage: { source: "api" }, text: `gate ${g.verdict}` };
    },
    now: () => clock,
    sleep: async (ms: number) => {
      slept.push(ms);
      clock += ms;
    },
    log: (t: string) => logs.push(t),
  };
  return { deps, calls, slept, logs, at: () => clock };
}

test("the resume line is read from the run's last line, not from a stage's text, and must not read as a flag", () => {
  assert.deepEqual(resumeOf(LIMITED.output), { branch: "feature/slug", task: "1.2" });
  assert.equal(resumeOf(line("run finished: failed, ... ledger x")), null, "no resume line");
  assert.equal(resumeOf(line("run finished: failed, x; the work is on b; resume: node src/run.ts --branch -x --task 1")), null);
  assert.deepEqual(resumeOf(line('run interrupted by SIGINT; the work is on b/c; resume: node src/run.ts --branch "b/c" --task 2.1')), { branch: "b/c", task: "2.1" });
  assert.deepEqual(resumeArgs(["--tasks", "3", "--branch", "main", "--profile", "docs"], { branch: "feature/x", task: "1.4" }), ["--profile", "docs", "--branch", "feature/x", "--task", "1.4"]);
  assert.equal(endingOf(LIMITED), "limit");
  assert.equal(endingOf({ code: 1, output: line("the close stage failed") }), "failed");
  assert.equal(endingOf({ code: 1, output: "[x]   . usage or rate limit hit during build" }), "failed", "a loop line is not the harness's");
  assert.ok(readFileSync(join(ROOT, "src", "run.ts"), "utf8").includes("`usage or rate limit hit during ${o.label}"), "the limit line the watchdog reads is the one src/run.ts says");
});

test("the resume command is quoted for the shell it is pasted into: bash, or PowerShell on Windows; the watchdog reads both", () => {
  assert.equal(quoteArg("feature/slug", "linux"), "feature/slug");
  assert.equal(quoteArg('a "$x" `y`', "linux"), '"a \\"\\$x\\" \\`y\\`"');
  assert.equal(quoteArg("feature/slug", "win32"), "feature/slug");
  assert.equal(quoteArg('it\'s "$x"', "win32"), `'it''s "$x"'`, "single quotes: nothing expands, a ' inside is doubled");
  assert.equal(quoteArg("a,b", "win32"), "'a,b'", "a bare comma makes an array in PowerShell");
  assert.equal(quoteArg("C:\\x\\run.ts", "win32"), "C:\\x\\run.ts");
  for (const platform of ["linux", "win32"]) {
    const cmd = ["node", "src/run.ts", "--repo", "https://example.invalid/r.git", "--setup", "npm ci && echo 'ok'", "--branch", "feature/a", "--task", "P7-18"].map((a) => quoteArg(a, platform)).join(" ");
    assert.deepEqual(resumeOf(line(`run finished: failed, x; the work is on feature/a; resume: ${cmd}`)), { branch: "feature/a", task: "P7-18" }, platform);
  }
  assert.deepEqual(resumeOf(line("run finished: failed, x; the work is on b/c; resume: node src/run.ts --branch 'b/c' --task '2.1'")), { branch: "b/c", task: "2.1" });
});

test("after a usage limit: waits until resets_at + 2 min, then restarts with --branch and --task from the resume line", async () => {
  const r = rig([LIMITED, { code: 0, output: "" }], [{ verdict: "ok" }, { verdict: "wait", resetsAt: RESET }, { verdict: "ok" }]);
  assert.equal(await watch(ARGS, { maxRestarts: 3 }, r.deps), 0);
  assert.equal(r.calls.length, 2);
  assert.deepEqual(r.calls[0].args, ARGS);
  const again = r.calls[1].args;
  assert.deepEqual(again.slice(-4), ["--branch", "feature/slug", "--task", "1.2"]);
  assert.equal(again.filter((a) => a === "--branch").length, 1);
  assert.ok(again.join(" ").includes("--profile mechanical --max-cost 10"));
  assert.equal(r.calls[1].env.HARNESS_RESUMED_FROM, "20261214T120000000Z-1");
  assert.equal(r.at(), Date.parse(RESET) + 2 * 60000, "slept to the reset plus 2 minutes");
});

test("a 429 while the gate says there is room is a throttle: no sleep to the reset, the restart is at once", async () => {
  const r = rig([LIMITED, { code: 0, output: "" }], [{ verdict: "ok" }, { verdict: "ok", resetsAt: RESET }]);
  assert.equal(await watch(ARGS, {}, r.deps), 0);
  assert.equal(r.calls.length, 2);
  assert.deepEqual(r.slept, []);
});

test("the gate counts the profile the run will: --profile, else --config's", () => {
  const cfg = join(tmp, "config.json");
  writeFileSync(cfg, JSON.stringify({ profile: "docs" }));
  assert.deepEqual(sizeOf(["--config", cfg, "--tasks", "2"]), { profile: "docs", nTasks: 2 });
  assert.deepEqual(sizeOf(["--config", cfg, "--profile", "fix"]), { profile: "fix", nTasks: 1 });
  writeFileSync(cfg, JSON.stringify({ profile: "nope" }));
  assert.deepEqual(sizeOf(["--config", cfg]), { profile: null, nTasks: 1 });
  assert.deepEqual(sizeOf(["--config", join(tmp, "missing.json")]), { profile: null, nTasks: 1 });
});

test("a --tasks run cut on a row: the row is resumed alone, then the first arguments start again for the rows it did not reach", async () => {
  const first = ["--repo", "https://example.invalid/fixture.git", "--branch", "main", "--tasks", "3", "--plugin", "../claude-skills"];
  const cut = { code: 1, output: [line("harness run 20261214T120000000Z-1: x"), line("  . rows closed: 9"), line("usage or rate limit hit during build:1.3: limit"), line("rows closed: 1"), line("run finished: failed, x; the work is on feature/b; resume: node src/run.ts --repo https://example.invalid/fixture.git --plugin ../claude-skills --branch feature/b --task 1.3")].join("\n") };
  const resumedOk = { code: 0, output: [line("harness run 20261214T170000000Z-2: x"), line("rows closed: 1"), line("run finished: done, x")].join("\n") };
  assert.equal(closedOf(cut.output), 1, "a loop line does not count");
  const r = rig([cut, resumedOk, { code: 0, output: line("rows closed: 1") }]);
  assert.equal(await watch(first, {}, r.deps), 0);
  assert.equal(r.calls.length, 3);
  assert.deepEqual(r.calls[1].args.slice(-4), ["--branch", "feature/b", "--task", "1.3"]);
  assert.deepEqual(r.calls[2].args, ["--repo", "https://example.invalid/fixture.git", "--branch", "main", "--plugin", "../claude-skills", "--tasks", "1"], "3 rows asked, 2 closed");
  assert.equal(r.calls[2].env.HARNESS_RESUMED_FROM, "20261214T170000000Z-2");

  // That start is a restart: with --max-restarts 1 there is none left for it.
  const capped = rig([cut, resumedOk]);
  assert.equal(await watch(first, { maxRestarts: 1 }, capped.deps), 1);
  assert.equal(capped.calls.length, 2);

  // Nothing left to start: every row asked for is closed; and a --task run is one row only.
  const all = rig([{ ...cut, output: cut.output.replace("rows closed: 1", "rows closed: 2") }, resumedOk]);
  assert.equal(await watch(first, {}, all.deps), 0);
  assert.equal(all.calls.length, 2);
  const one = rig([LIMITED, resumedOk]);
  assert.equal(await watch(ARGS, {}, one.deps), 0);
  assert.equal(one.calls.length, 2);
});

test("a limit with no reset time polls every 10 minutes while the gate cannot tell, then restarts", async () => {
  // the first start, the reading right after the limit, two polls that cannot tell, then room
  const gates = [{ verdict: "ok" as Verdict }, { verdict: "unknown" as Verdict }, { verdict: "unknown" as Verdict }, { verdict: "unknown" as Verdict }, { verdict: "ok" as Verdict }];
  const r = rig([LIMITED, { code: 0, output: "" }], gates);
  assert.equal(await watch(ARGS, {}, r.deps), 0);
  assert.deepEqual(r.slept, [600000, 600000]);
  assert.equal(r.calls.length, 2);
});

test("stops after --max-restarts", async () => {
  const r = rig([LIMITED, LIMITED, LIMITED], [{ verdict: "ok" }]);
  assert.equal(await watch(ARGS, { maxRestarts: 2 }, r.deps), 1);
  assert.equal(r.calls.length, 3, "the first run and two restarts");
  assert.match(r.logs.at(-1)!, /--max-restarts reached/);
});

test("no restart on exit 2 or on a failed run; a cap and an interruption restart at once once the gate allows", async () => {
  for (const code of [2, 1]) {
    const r = rig([{ code, output: line("bad") }]);
    assert.equal(await watch(ARGS, {}, r.deps), 1);
    assert.equal(r.calls.length, 1);
  }
  const r = rig([{ code: 4, output: "" }, { code: 130, output: "" }, { code: 0, output: "" }]);
  assert.equal(await watch(ARGS, {}, r.deps), 0);
  assert.equal(r.calls.length, 3);
  assert.deepEqual(r.calls[1].args, ARGS, "no resume line: the same arguments");
  assert.deepEqual(r.slept, []);
});

test("the first start waits while the gate says wait", async () => {
  const r = rig([{ code: 0, output: "" }], [{ verdict: "wait", resetsAt: RESET }, { verdict: "ok" }]);
  assert.equal(await watch(ARGS, {}, r.deps), 0);
  assert.equal(r.at(), Date.parse(RESET) + 2 * 60000);
});

test("--dry-run asks the gate, prints the command and starts nothing", async () => {
  const r = rig([], [{ verdict: "wait", resetsAt: RESET }]);
  assert.equal(await watch(ARGS, { dryRun: true }, r.deps), 0);
  assert.equal(r.calls.length, 0);
  assert.deepEqual(r.slept, []);
  assert.match(r.logs.at(-1)!, /^would start: node .*run\.ts --repo .* --task 1\.2/);
  // The CLI too, with a stub reading and no lock taken.
  const runs = mkdtempSync(join(tmp, "runs-"));
  const cli = spawnSync(process.execPath, [join(ROOT, "src", "watch.ts"), "--dry-run", "--", ...ARGS, "--runs", runs], { encoding: "utf8", env: { ...process.env, HARNESS_USAGE_STUB: JSON.stringify({ source: "api", fiveHour: 20 }) } });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /gate ok: window 20%/);
  assert.match(cli.stdout, /would start: node /);
  assert.ok(!existsSync(join(runs, "watch.lock")));
});

test("one watchdog at a time: a live pid's lock is refused, a dead one's is taken over", () => {
  const lock = join(mkdtempSync(join(tmp, "lock-")), "watch.lock");
  assert.equal(takeLock(lock), null);
  assert.match(takeLock(lock, 1) ?? "", /another watchdog \(pid \d+\) holds/);
  writeFileSync(lock, "999999999");
  assert.equal(takeLock(lock, 42), null);
  assert.equal(readFileSync(lock, "utf8"), "42");
});

// The real watchdog over the real src/run.ts and the fake sbx, for what a signal to it does.
const NO_SIGNALS = { skip: process.platform === "win32" ? "a signal cannot be handled there" : false };
function watchdog(name: string, scenario: object, usage: object) {
  const dir = join(tmp, name);
  const runs = join(dir, "runs");
  const log = join(dir, "sbx.log");
  mkdirSync(dir);
  writeFileSync(log, "");
  writeFileSync(join(dir, "scenario.json"), JSON.stringify(scenario));
  const plugin = resolve(process.env.ALON_SKILLS_DIR ?? join(ROOT, "..", "claude-skills"));
  const w = spawn(process.execPath, [join(ROOT, "src", "watch.ts"), "--", "--repo", "https://example.invalid/fixture.git", "--plugin", plugin, "--task", "1.2", "--profile", "engine", "--runs", runs], {
    env: { ...process.env, HARNESS_SBX_CMD: JSON.stringify([process.execPath, join(ROOT, "test", "fake-sbx.mjs")]), FAKE_SBX_LOG: log, FAKE_SBX_SCENARIO: join(dir, "scenario.json"), HARNESS_USAGE_STUB: JSON.stringify(usage) },
  });
  let out = "";
  w.stdout.on("data", (d) => (out += d));
  w.stderr.on("data", (d) => (out += d));
  const closed = new Promise<number | null>((done) => w.on("exit", done));
  const until = async (what: string, isTrue: () => boolean) => {
    for (const end = Date.now() + 60000; !isTrue(); await pause(20)) assert.ok(Date.now() < end, `waited 60 s for ${what}\n${out}`);
  };
  const ledgers = () => readdirSync(runs).filter((f) => f.endsWith(".jsonl"));
  return {
    w, closed, until, ledgers,
    out: () => out,
    sbxDid: (text: string) => readFileSync(log, "utf8").includes(text) || w.exitCode !== null,
    lastRow: () => JSON.parse(readFileSync(join(runs, ledgers()[0]), "utf8").trim().split("\n").at(-1)!),
    isLocked: () => existsSync(join(runs, "watch.lock")),
  };
}
const UNKNOWN = { source: "unavailable", reason: "test" };

test("a stopped watchdog stops its run first: the sandbox is stopped, the ledger is closed, the lock goes last, nothing restarts", NO_SIGNALS, async () => {
  const d = watchdog("stopped", { stopSleepMs: 1000, stages: { scout: { sleepMs: 20000 } } }, UNKNOWN);
  await d.until("the scout stage", () => d.sbxDid('"stage":"scout"'));
  d.w.kill("SIGTERM");
  await d.until("sbx stop", () => d.sbxDid('"verb":"stop"'));
  assert.equal(d.w.exitCode, null, `the watchdog waits for its run\n${d.out()}`);
  assert.ok(d.isLocked(), "the lock is held while the run is stopping");
  assert.equal(await d.closed, 130, d.out());
  assert.equal(d.ledgers().length, 1, "no second run was started");
  assert.equal(d.lastRow().outcome, "interrupted");
  assert.match(d.out(), /run interrupted by SIGTERM; the work is on feature\/slug; resume: node /, "the run's last line is shown");
  assert.ok(!d.isLocked());
});

test("a second signal does not wait for the run", NO_SIGNALS, async () => {
  const d = watchdog("twice", { stopSleepMs: 3000, stages: { scout: { sleepMs: 20000 } } }, UNKNOWN);
  await d.until("the scout stage", () => d.sbxDid('"stage":"scout"'));
  d.w.kill("SIGTERM");
  await d.until("sbx stop", () => d.sbxDid('"verb":"stop"'));
  d.w.kill("SIGTERM");
  assert.equal(await d.closed, 130, d.out());
  assert.notEqual(d.lastRow().outcome, "interrupted", "the run was still stopping");
  await d.until("the run to end by itself", () => d.lastRow().outcome === "interrupted");
});

test("a signal while the watchdog waits for the window ends it at once, with the lock freed", NO_SIGNALS, async () => {
  const d = watchdog("waiting", {}, { source: "api", fiveHour: 100, resetsAt: new Date(Date.now() + 3600000).toISOString() });
  await d.until("the wait", () => / waiting \d+ min/.test(d.out()));
  d.w.kill("SIGTERM");
  assert.equal(await d.closed, 130, d.out());
  assert.deepEqual(d.ledgers(), []);
  assert.ok(!d.isLocked());
});

test("a watchdog whose output went away with the signal (Ctrl-C on a pipe) still waits for its run", NO_SIGNALS, async () => {
  const d = watchdog("piped", { stopSleepMs: 500, stages: { scout: { sleepMs: 20000 } } }, UNKNOWN);
  await d.until("the scout stage", () => d.sbxDid('"stage":"scout"'));
  d.w.stdout.destroy();
  d.w.kill("SIGINT");
  assert.equal(await d.closed, 130, d.out());
  assert.equal(d.lastRow().outcome, "interrupted");
  assert.doesNotMatch(d.out(), /EPIPE/);
});
