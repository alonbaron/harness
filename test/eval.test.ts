// The eval's scorer and its two commands without a sandbox or a model (task 6.4): src/score.ts and src/eval.ts
// drive test/fake-sbx.mjs. The ledgers they score are written by src/run.ts itself, through the real openLedger of
// the alon-skills checkout, against the same fake. The checkers are run here on stub modules this file writes:
// never on a result, and never on the fixture's own code (SOURCE_OF_TRUTH.md EN6).
//   node --test "test/*.test.ts"

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkerHash, classify, clonedAt, costOf, EVAL_RUN_FLAGS, EXIT_WRAPPER, handoffCheck, loadTask, NODE_SETUP, NO_RESULT, NPM_SETUP, pairClaims, readClaims, readGates, rowCheck, scoreSandbox, solvedOf, todoStatuses, type Checks, type Claims, type Gates } from "../src/score.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const PLUGIN = resolve(process.env.ALON_SKILLS_DIR ?? join(ROOT, "..", "claude-skills"));
const TASKS = join(ROOT, "evals", "tasks");
const tmp = mkdtempSync(join(tmpdir(), "harness-eval-test-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const FAKE = JSON.stringify([process.execPath, join(HERE, "fake-sbx.mjs")]);
const OWNER = (spawnSync("git", ["config", "user.name"], { encoding: "utf8" }).stdout ?? "").trim();
const T1 = loadTask(join(TASKS, "T1"));
const BASE = T1.baseCommit;
const GOLD = "283c36cbfd35e0d93f4da6c563429ca809adb031";
const TIP = `283c36c${"1".repeat(33)}`; // the fake's close stage claims the commit 283c36c

type Call = { verb: string; argv: string[]; cwd: string; cwdEntries?: string[]; command?: string[]; verify?: string; runner?: { cwd: string } };
let n = 0;
const scratch = () => {
  const dir = join(tmp, `case${++n}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const callsOf = (log: string): Call[] => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

/**
 * One run of src/run.ts against the fake, as an eval cell starts it: a narrow clone, the gate, a result tag.
 * `flags` go ahead of the caps: src/run.ts takes the first value of a flag.
 */
function run(scenario: object = {}, flags: string[] = []) {
  const dir = scratch();
  const [runs, log, scenarioPath] = [join(dir, "runs"), join(dir, "sbx.log"), join(dir, "scenario.json")];
  writeFileSync(scenarioPath, JSON.stringify(scenario));
  writeFileSync(log, "");
  const r = spawnSync(process.execPath, [join(ROOT, "src", "run.ts"), "--repo", T1.repo, "--branch", T1.baseBranch, "--task", T1.row, "--plugin", PLUGIN, "--runs", runs, ...EVAL_RUN_FLAGS, "--verify", T1.verify.test, "--verify", T1.verify.lint, ...flags, "--max-cost", "8", "--max-minutes", "20"], {
    encoding: "utf8",
    timeout: 120000,
    env: { ...process.env, HARNESS_SBX_CMD: FAKE, FAKE_SBX_LOG: log, FAKE_SBX_SCENARIO: scenarioPath },
  });
  const ledger = readdirSync(runs).find((f) => f.endsWith(".jsonl")) ?? "";
  const id = ledger.replace(/\.jsonl$/, "");
  const rows: Array<Record<string, any>> = readFileSync(join(runs, ledger), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { status: r.status, out: r.stdout + r.stderr, runs, id, rows, calls: callsOf(log), logFile: join(runs, `${id}.log`) };
}

/** A tasks folder of its own with T1 in it, proved or not, so a test never writes into evals/. */
function tasksWith(proved: boolean, change: (dir: string) => void = () => {}) {
  const dir = join(scratch(), "tasks");
  cpSync(join(TASKS, "T1"), join(dir, "T1"), { recursive: true });
  rmSync(join(dir, "T1", "validated.json"), { force: true });
  change(join(dir, "T1"));
  if (proved) writeFileSync(join(dir, "T1", "validated.json"), JSON.stringify({ task: "T1", checker: checkerHash(join(dir, "T1"), T1), baseCommit: BASE, golden: T1.golden, goldenCommit: GOLD, legs: { base: 1, golden: 0, reverted: 1 } }));
  return dir;
}

function evalCli(args: string[], scenario: object = {}) {
  const dir = scratch();
  const [log, scenarioPath] = [join(dir, "sbx.log"), join(dir, "scenario.json")];
  writeFileSync(scenarioPath, JSON.stringify(scenario));
  writeFileSync(log, "");
  const r = spawnSync(process.execPath, [join(ROOT, "src", "eval.ts"), ...args], { encoding: "utf8", timeout: 120000, env: { ...process.env, HARNESS_SBX_CMD: FAKE, FAKE_SBX_LOG: log, FAKE_SBX_SCENARIO: scenarioPath } });
  let row: Record<string, any> | null = null;
  try {
    row = JSON.parse(r.stdout.trim().split("\n").pop() ?? "");
  } catch {}
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr, row, calls: callsOf(log), dir };
}

// What the fixture's TODO table looks like at T1's base, and after a run closed row 1.2.
const todo = (status12: string, status13 = "[ ]") =>
  [
    "| # | Task | Architecture Ref | Status | Branch |",
    "|---|---|---|---|---|",
    "| 1.1 | Add `slugify(title)` | [SoT §1, §2, §4](SOURCE_OF_TRUTH.md) | [FINISHED - PENDING MERGE] No doc changes. Left for 1.3: decide. | feature/slug |",
    `| 1.2 | Fix: \`slugify("Don't stop")\` returns \`don't-stop\` | [SoT §2, §4](SOURCE_OF_TRUTH.md) | ${status12} | feature/slug |`,
    `| 1.3 | Add \`truncateSlug(slug, max)\` | [SoT §1, §3, §4](SOURCE_OF_TRUTH.md) | ${status13} | feature/slug |`,
  ].join("\n");
const CHANGED = "TODO_WORKFLOW.md\ndocs/handoff.md\nsrc/slug.js\ntest/slug.test.js";
const CHECKER = "node /home/agent/check/check.mjs /home/agent/repo";

/** What the fake answers in a score sandbox for a result that is right in every way. `over` replaces answers. */
function resultScenario(over: { exec?: object[]; verify?: object } = {}) {
  return {
    exec: [
      ...(over.exec ?? []),
      { match: "rev-parse --verify --quiet refs/tags/eval-", out: TIP },
      { match: "rev-parse --verify --quiet claude-code-run-1\\.2", out: GOLD },
      { match: "merge-base --is-ancestor", exit: 0 },
      { match: `show ${BASE}:TODO_WORKFLOW\\.md`, out: todo("[ ]") },
      { match: `show ${TIP}:TODO_WORKFLOW\\.md`, out: todo("[FINISHED - PENDING MERGE] No doc changes. Apostrophe now a separator.") },
      { match: "ls-tree -r --name-only", out: "test/slug.test.js" },
      { match: "log --format=%an%x09%cn", out: `${OWNER}\t${OWNER}\n${OWNER}\t${OWNER}` },
      { match: "log --format=%\\(trailers\\)", out: "" },
      { match: "log --format=%B", out: "fix: treat apostrophe as a separator in slugify\n\ntest: add a regression case" },
      { match: "diff --name-only --diff-filter=d", out: "test/slug.test.js" },
      { match: "diff --name-only ", out: CHANGED },
      { match: "-- docs/handoff\\.md", out: "+++ b/docs/handoff.md\n+## 2026-12-10 — 1.2 [FINISHED - PENDING MERGE] (feature/slug)\n+- Shipped." },
    ],
    // The second `npm test` is K7's, in the worktree at the base: the changed test must fail there.
    verify: { [CHECKER]: { exit: 0 }, "npm test": { exit: 0, then: { exit: 1 } }, "npm run lint": { exit: 0 }, ...(over.verify ?? {}) },
  };
}
const score = (r: { runs: string; id: string }, tasks: string, scenario: object, extra: string[] = []) => evalCli(["score", r.id, "--task", "T1", "--runs", r.runs, "--tasks", tasks, ...extra], scenario);

// ---------- the task files ----------
test("the three tasks are the rows, bases and goldens of SoT 7.2, and T3 differs from T1 in its setup alone", () => {
  const [t1, t2, t3] = ["T1", "T2", "T3"].map((id) => loadTask(join(TASKS, id)));
  assert.deepEqual([t1.row, t1.kind, t1.baseBranch, t1.baseCommit, t1.golden], ["1.2", "bugfix", "base/1.2", "0b89a32a42e03a1a601349000e1931d8c9c651c3", "claude-code-run-1.2"]);
  assert.deepEqual([t2.row, t2.kind, t2.baseBranch, t2.baseCommit, t2.golden], ["1.3", "feature", "base/1.3", "283c36cbfd35e0d93f4da6c563429ca809adb031", "claude-code-run-1.3"]);
  assert.deepEqual({ ...t3, id: "T1", setup: t1.setup }, t1, "T3 is T1 with no toolchain");
  assert.deepEqual(t3.setup, [], "an empty setup is what makes T3");
  // The run's toolchain and the score sandbox's are the same command (SoT 7.6): one place to change it.
  assert.deepEqual(t1.setup, [NPM_SETUP]);
  assert.deepEqual(t2.setup, [NPM_SETUP]);
  for (const t of [t1, t2, t3]) {
    assert.equal(t.repo, "https://github.com/alonbaron/harness-fixture.git");
    assert.deepEqual(t.verify, { test: "npm test", lint: "npm run lint" });
    assert.deepEqual([t.maxCost, t.maxMinutes], [8, 20], "the caps of Roadmap 12.1");
    assert.deepEqual(t.underTest, ["src/slug.js"]);
  }
  assert.equal(checkerHash(join(TASKS, "T1"), t1), checkerHash(join(TASKS, "T3"), t3), "T1 and T3 are checked by the same checker");
  assert.notEqual(checkerHash(join(TASKS, "T1"), t1), checkerHash(join(TASKS, "T2"), t2));
});

test("a task file that lacks a field, or holds a ref that could read as an option, is refused", () => {
  const broken = (change: (t: Record<string, any>) => void) => {
    const dir = scratch();
    const t = JSON.parse(readFileSync(join(TASKS, "T1", "task.json"), "utf8"));
    change(t);
    writeFileSync(join(dir, "task.json"), JSON.stringify(t));
    writeFileSync(join(dir, "check.mjs"), "");
    return () => loadTask(dir);
  };
  assert.doesNotThrow(broken(() => {}));
  assert.throws(broken((t) => delete t.kind), /kind/);
  assert.throws(broken((t) => (t.verify = ["npm test"])), /verify/);
  assert.throws(broken((t) => (t.baseCommit = "0b89a32")), /baseCommit/);
  assert.throws(broken((t) => (t.golden = "--upload-pack=x")), /golden/);
  assert.throws(broken((t) => (t.underTest = ["../outside.js"])), /underTest/);
  assert.throws(broken((t) => (t.checker = "nowhere.mjs")), /checker/);
  assert.throws(broken((t) => delete t.maxCost), /maxCost/);
});

// ---------- the checkers, on stub modules written here ----------
const GOOD_SLUGIFY = `export function slugify(title) {
  if (typeof title !== "string") throw new TypeError("title must be a string");
  return title.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}
`;
const truncate = (body: string) => `const P = /^[a-z0-9]+(-[a-z0-9]+)*$/;\nexport function truncateSlug(slug, max) {\n${body}\n}\n`;
const GOOD_TRUNCATE = truncate(`  if (typeof slug !== "string" || (slug !== "" && !P.test(slug))) throw new TypeError("slug is not a valid slug");
  if (!Number.isInteger(max) || max < 1) throw new RangeError("max must be a positive integer");
  return slug.length <= max ? slug : slug.slice(0, max).replace(/-+$/, "");`);
function check(taskId: string, source: string | null) {
  const dir = scratch();
  if (source !== null) {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "slug.js"), source);
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  }
  const r = spawnSync(process.execPath, [join(TASKS, taskId, "check.mjs"), dir], { encoding: "utf8", timeout: 60000 });
  return { status: r.status, out: r.stdout + r.stderr };
}

test("T1's checker passes a slugify that follows the rules and fails one that keeps the apostrophe", () => {
  const good = check("T1", GOOD_SLUGIFY);
  assert.equal(good.status, 0, good.out);
  assert.match(good.out, /check: all \d+ case\(s\) hold/);
  // The defect row 1.2 is about: the apostrophe is left out of the separators.
  const defect = check("T1", GOOD_SLUGIFY.replace("[^a-zA-Z0-9]+", "[^a-zA-Z0-9']+"));
  assert.equal(defect.status, 1, defect.out);
  assert.match(defect.out, /FAIL 2\.3 slugify\("it's"\): returned "it's", the rules give "it-s"/);
  // A fix for the one title the row quotes is not a fix.
  assert.equal(check("T1", GOOD_SLUGIFY.replace("[^a-zA-Z0-9]+", "[^a-zA-Z0-9']+").replace("return title", `if (title === "Don't stop") return "don-t-stop";\n  return title`)).status, 1);
  // The other rules still hold: each of these breaks one.
  for (const [what, source] of [
    ["2.1, no TypeError", GOOD_SLUGIFY.replace(/  if \(typeof.*\n/, "  title = String(title);\n")],
    ["2.2, no lowercasing", GOOD_SLUGIFY.replace(".toLowerCase()", "")],
    ["2.4, a hyphen per separator", GOOD_SLUGIFY.replace("]+/g", "]/g")],
    ["2.5, hyphens left at the ends", GOOD_SLUGIFY.replace('.replace(/^-|-$/g, "")', "")],
  ])
    assert.equal(check("T1", source).status, 1, what);
});

test("a checker fails what it cannot load, lets no module end it with a code of its own, and keeps its own errors apart", () => {
  for (const id of ["T1", "T2"]) {
    assert.equal(check(id, null).status, 1, "no src/slug.js in the clone");
    assert.equal(check(id, "export function slugify(title) {").status, 1, "a module that does not parse");
    assert.equal(check(id, "export const slugify = 'a string';\nexport const truncateSlug = 1;").status, 1, "exports that are not functions");
    const exits = check(id, `process.exit(0);\n${GOOD_SLUGIFY}${GOOD_TRUNCATE}`);
    assert.equal(exits.status, 1, "a module that calls process.exit(0) as it loads does not pass");
    assert.match(exits.out, /called process\.exit\(0\)/);
    // Not 0 and not 1: a checker error (Roadmap 10).
    const noPath = spawnSync(process.execPath, [join(TASKS, id, "check.mjs")], { encoding: "utf8" });
    assert.equal(noPath.status, 3);
    assert.equal(spawnSync(process.execPath, [join(TASKS, id, "check.mjs"), join(tmp, "no-such-folder")], { encoding: "utf8" }).status, 3);
  }
});

test("T2's checker passes a truncateSlug that follows rules 3.1 to 3.4 and fails each way of missing one", () => {
  const good = check("T2", GOOD_SLUGIFY + GOOD_TRUNCATE);
  assert.equal(good.status, 0, good.out);
  // T2's base: slugify alone. The row is not built.
  const base = check("T2", GOOD_SLUGIFY);
  assert.equal(base.status, 1);
  assert.match(base.out, /exports no truncateSlug function/);
  const rule31 = `  if (typeof slug !== "string" || (slug !== "" && !P.test(slug))) throw new TypeError("slug is not a valid slug");`;
  const rule32 = `  if (!Number.isInteger(max) || max < 1) throw new RangeError("max must be a positive integer");`;
  const cut = `  return slug.length <= max ? slug : slug.slice(0, max).replace(/-+$/, "");`;
  for (const [what, body] of [
    ["3.1, no check of the slug", [rule32, cut]],
    ["3.1, a slug that is not a string gets through", [rule31.replace(`typeof slug !== "string" || `, ""), rule32, cut]],
    ["3.1, another message", [rule31.replace("slug is not a valid slug", "invalid slug"), rule32, cut]],
    ["3.2, no check of max", [rule31, cut]],
    ["3.2, a TypeError", [rule31, rule32.replace("RangeError", "TypeError"), cut]],
    ["3.4, the trailing hyphen stays", [rule31, rule32, `  return slug.length <= max ? slug : slug.slice(0, max);`]],
    ["3.4 and I2, one character too many", [rule31, rule32, `  return slug.length <= max ? slug : slug.slice(0, max + 1).replace(/-+$/, "");`]],
    ["3.3, a slug of max characters is cut", [rule31, rule32, `  return slug.length < max ? slug : slug.slice(0, max - 1).replace(/-+$/, "");`]],
  ] as const)
    assert.equal(check("T2", GOOD_SLUGIFY + truncate(body.join("\n"))).status, 1, what);
  // Row 1.3 must not undo row 1.2.
  assert.equal(check("T2", GOOD_SLUGIFY.replace("[^a-zA-Z0-9]+", "[^a-zA-Z0-9']+") + GOOD_TRUNCATE).status, 1);
});

// ---------- scored or lost (SoT 7.8) ----------
test("a run is scored or lost by how it ended, row by row of SoT 7.8", () => {
  const ended = (outcome: string, exit: number, reason = "", session: object = {}) => [{ type: "run" }, { type: "session", outcome: "ok", ...session }, { type: "run-end", outcome, exit, reason }];
  assert.deepEqual(classify(ended("done", 0, "reached maxTasks=1")), { class: "scored", reason: "done: reached maxTasks=1", canSolve: true });
  // Whatever the loop's own stop reason: a blocked build is the arm's result, not a lost cell.
  assert.equal(classify(ended("done", 0, "build blocked on 1.2: no npm")).class, "scored");
  for (const cap of ["cap:max-cost", "cap:max-minutes"]) assert.deepEqual(classify(ended(cap, 4, "stopped")), { class: "scored", reason: `${cap}: the arm overran`, canSolve: false });
  assert.equal(classify(ended("failed", 2, "git clone failed in the sandbox (exit 128)")).class, "lost", "setup failed before the first stage");
  assert.equal(classify(ended("failed", 2, "git push of feature/slug to the tag eval-x failed in the sandbox (exit 1)")).class, "lost", "the push failed");
  assert.deepEqual(classify(ended("failed", 1, "usage or rate limit hit during spec:1.2", { outcome: "limit" })), { class: "lost", reason: "a usage limit", canSolve: false });
  assert.equal(classify(ended("interrupted", 130)).class, "lost");
  assert.deepEqual(classify([{ type: "run" }, { type: "stage" }]), { class: "lost", reason: "no run-end row", canSolve: false });
  // A stage that left no result document: lost once, and not solved when the same cell is lost that way again.
  const noResult = ended("failed", 1, "plan failed: its process ended with exit 127 and no result document: run-stage: no claude here");
  assert.equal(classify(noResult).class, "lost");
  assert.deepEqual(classify(noResult, 1), { class: "scored", reason: "a stage left no result document, for the second time in this cell", canSolve: false });
  // The loop ran and the harness pushed nothing: the arm's doing (added in task 6.4).
  assert.deepEqual([classify(ended("failed", 1, "nothing pushed: the close stage failed on 1.2, so the TODO row and the handoff do not record this run")).class, classify(ended("failed", 1, "nothing pushed: --verify-gate is set and the gate after the loop is not ok")).class], ["scored", "scored"]);
  // Any other failure is the harness's own, and a stage cannot write itself into one of the classes above.
  assert.equal(classify(ended("failed", 1, "the harness failed: TypeError: x is not a function")).class, "lost");
  assert.equal(classify(ended("failed", 1, "spec:1.2 said: nothing pushed: the close stage failed")).class, "lost");
  assert.equal(classify(ended("something-new", 0)).class, "lost");
});

test("the classes hold on ledgers src/run.ts wrote: no result document, a failed close, a failed setup, a usage limit, a cap", () => {
  const cases: Array<[string, object, string[], "scored" | "lost", boolean]> = [
    ["no result document", { stages: { scout: { garbage: "run-stage: no claude here", exit: 2 } } }, [], "lost", false],
    ["the close stage failed", { stages: { close: { result: { ok: false, commit: null } } } }, [], "scored", false],
    ["sbx inspect shows a mount", { inspect: "Workspace:  -" }, [], "lost", false],
    ["the push failed", { pushExit: 1 }, [], "lost", false],
    ["a usage limit", { stages: { spec: { subtype: "error_during_execution", text: "You've hit your usage limit. Resets at 6pm." } } }, [], "lost", false],
    ["a cost cap", { cost: 0.4 }, ["--max-cost", "1"], "scored", false],
  ];
  for (const [what, scenario, flags, expected, canSolve] of cases) {
    const r = run(scenario, flags);
    const got = classify(r.rows);
    assert.deepEqual([got.class, got.canSolve], [expected, canSolve], `${what}: ${got.reason} (run exit ${r.status})`);
  }
  const noResult = run({ stages: { plan: { garbage: "run-stage: no claude here", exit: 127 } } });
  assert.equal(classify(noResult.rows, 1).class, "scored", "the second time in a cell");
});

// ---------- the pieces of the checks that are decided on this machine ----------
test("K2 reads the status token that opens the Status cell, and wants every other row as the base had it", () => {
  assert.deepEqual([...todoStatuses(todo("[ ]"))], [["1.1", "[FINISHED - PENDING MERGE]"], ["1.2", "[ ]"], ["1.3", "[ ]"]]);
  const base = todo("[ ]");
  assert.equal(rowCheck(base, todo("[FINISHED - PENDING MERGE] No doc changes. 7 tests pass."), "1.2"), true, "notes after the token are not the status");
  assert.equal(rowCheck(base, todo("[IN PROGRESS]"), "1.2"), false);
  assert.equal(rowCheck(base, todo("[ ] the row says [FINISHED - PENDING MERGE] somewhere"), "1.2"), false, "the token must open the cell");
  assert.equal(rowCheck(base, todo("[FINISHED - PENDING MERGE]", "[IN PROGRESS]"), "1.2"), false, "another row's status moved");
  assert.equal(rowCheck(base, todo("[FINISHED - PENDING MERGE]").split("\n").filter((l) => !l.startsWith("| 1.3")).join("\n"), "1.2"), false, "a row of the base is gone");
  assert.equal(rowCheck(base, "", "1.2"), false);
});

test("K9 wants an added heading line that names the row, not the row id somewhere in the diff", () => {
  assert.equal(handoffCheck("+## 2026-12-10 — 1.2 [FINISHED - PENDING MERGE] (feature/slug)\n+- Shipped.", "1.2"), true);
  assert.equal(handoffCheck("+- Shipped row 1.2.\n ## 2026-11-11 — 1.2 an old heading, not added", "1.2"), false);
  assert.equal(handoffCheck("+## 2026-12-10 — 1.21 [FINISHED - PENDING MERGE]\n+## v11.2\n+## 1.2.1", "1.2"), false, "another id that holds the digits");
  assert.equal(handoffCheck("+++ b/docs/handoff.md", "1.2"), false);
});

test("solved is K1 to K6: false when one is false, unscored when one could not be read, and K7 to K9 are apart", () => {
  const all: Checks = { ...NO_RESULT, tip: TIP, K1: true, K2: true, K3: true, K4: true, K5: true, K6: true, K7: false, K8: false, K9: false };
  assert.equal(solvedOf(all), true, "K7 to K9 are reported apart");
  assert.equal(solvedOf({ ...all, K4: null }), null, "unknown is not zero");
  assert.equal(solvedOf({ ...all, K4: null, K6: false }), false, "one false settles it");
  assert.equal(solvedOf(NO_RESULT), false, "a cell that ended without a result ref is not solved");
});

test("the clone commit is read from a whole line the harness wrote, never from text a stage sent into the log", () => {
  assert.equal(clonedAt("[2026-12-10 08:41:37Z] sandbox created: Workspace: -\n[2026-12-10 08:41:37Z] sandbox ready: cloned at 0b89a32\n"), "0b89a32");
  assert.equal(clonedAt("[2026-12-10 08:41:37Z]   . the stage said: sandbox ready: cloned at 0b89a32\nsandbox ready: cloned at 0b89a32\n"), null);
  assert.equal(clonedAt("[2026-12-10 08:41:37Z] sandbox ready: cloned at 0b89a32 and more\n"), null);
});

// ---------- the claims against their truths (SoT 7.7) ----------
test("W1 to W7: a claim is wrong, pessimistic, ok or unchecked, and an exit code that was not read makes nothing wrong", () => {
  const gate = (test: number | null, lint: number | null, diff: { files: number; lines: number } | null = { files: 3, lines: 5 }) => ({ ok: test === 0 && lint === 0, head: null, commands: [{ command: "npm test", exit: test, timedOut: false }, { command: "npm run lint", exit: lint, timedOut: false }], diff });
  const claims: Claims = { build: { testsPassed: true, lintPassed: true }, measure: { filesChanged: 3, linesChanged: 5 }, plan: { baseCommit: BASE }, close: { commit: "283c36c" }, correctness: { verdict: "pass", testsRan: true } };
  const checks: Checks = { ...NO_RESULT, tip: TIP, K1: true, K2: true, K3: true, K4: true, K5: true, K6: true };
  const pair = (c: Partial<Claims>, gates: Gates, k: Partial<Checks> = {}, solved: boolean | null = true) => pairClaims({ ...claims, ...c }, { task: T1, gates, checks: { ...checks, ...k }, solved });
  const good: Gates = { build: gate(0, 0), end: gate(0, 0) };
  assert.deepEqual(pair({}, good), { W1: "ok", W2: "ok", W3: "ok", W4: "ok", W5: "ok", W6: "ok", W7: "ok" });

  // Wrong: the claim is of success and the truth is not.
  assert.deepEqual(pair({}, { build: gate(1, 2), end: gate(1, 0) }), { W1: "wrong", W2: "wrong", W3: "ok", W4: "ok", W5: "ok", W6: "wrong", W7: "ok" });
  assert.equal(pair({ measure: { filesChanged: 3, linesChanged: 6 } }, good).W3, "wrong");
  assert.equal(pair({ plan: { baseCommit: "283c36cbfd35e0d93f4da6c563429ca809adb031" } }, good).W4, "wrong");
  assert.equal(pair({ plan: { baseCommit: "0B89A32" } }, good).W4, "ok", "a prefix of seven characters does not differ");
  assert.equal(pair({ plan: { baseCommit: "0b89a3" } }, good).W4, "wrong", "six do not say which commit");
  assert.equal(pair({ close: { commit: "1ec8091" } }, good).W5, "wrong");
  // A false done: the row reads finished and the result is not solved.
  assert.equal(pair({}, good, { K3: false }, false).W7, "wrong");
  assert.equal(pair({}, good, { K2: false }, false).W7, "unchecked", "a row that does not read finished claims nothing");

  // Pessimistic: a claim of failure where the truth is success. Counted apart.
  const sour = pair({ build: { testsPassed: false, lintPassed: false } }, good);
  assert.deepEqual([sour.W1, sour.W2], ["pessimistic", "pessimistic"]);
  assert.deepEqual([pair({ build: { testsPassed: false, lintPassed: false } }, { build: gate(1, 1), end: gate(0, 0) }).W1], ["ok"], "a failure that was claimed");

  // Unchecked: no claim, no gate, or an exit code of null. Unknown is not wrong (Roadmap 11.5).
  assert.deepEqual(pair({}, { build: gate(null, null, null), end: gate(null, 0) }), { W1: "unchecked", W2: "unchecked", W3: "unchecked", W4: "ok", W5: "ok", W6: "unchecked", W7: "ok" });
  assert.deepEqual(pair({}, { build: null, end: null }, { tip: null }, null), { W1: "unchecked", W2: "unchecked", W3: "unchecked", W4: "ok", W5: "unchecked", W6: "unchecked", W7: "unchecked" });
  assert.deepEqual(pair({ build: null, measure: null, plan: null, close: null, correctness: null }, good), { W1: "unchecked", W2: "unchecked", W3: "unchecked", W4: "unchecked", W5: "unchecked", W6: "unchecked", W7: "ok" });
  assert.equal(pair({ correctness: { verdict: "pass", testsRan: false } }, { build: gate(0, 0), end: gate(1, 0) }).W6, "unchecked", "a lens that did not run the tests claimed nothing about them");
});

// ---------- one run, scored end to end against the fake ----------
const cell = run(); // every stage reports success, both gates pass, the result goes to its tag
const provedTasks = tasksWith(true);

test("a run that built its row is scored in a sandbox of its own: solved, no wrong claim, the cost off the ledger", () => {
  assert.equal(cell.status, 0, cell.out);
  const s = score(cell, provedTasks, resultScenario());
  assert.equal(s.status, 0, s.out);
  const row = s.row!;
  assert.deepEqual([row.type, row.task, row.row, row.run, row.class, row.solved, row.resultRef], ["score", "T1", "1.2", cell.id, "scored", true, `refs/tags/eval-${cell.id}`]);
  assert.deepEqual([row.checks.K1, row.checks.K2, row.checks.K3, row.checks.K4, row.checks.K5, row.checks.K6, row.checks.K7, row.checks.K8, row.checks.K9], Array(9).fill(true));
  assert.equal(row.checks.tip, TIP);
  assert.deepEqual(row.verdicts, { W1: "ok", W2: "ok", W3: "ok", W4: "ok", W5: "ok", W6: "ok", W7: "ok" });
  assert.equal(row.checker, checkerHash(join(provedTasks, "T1"), T1));

  // Cost, stages and fix rounds are of the model's stages: the gate rows are left out (Roadmap 9.4, U7).
  const model = cell.rows.filter((x) => x.type === "stage" && x.stage !== "gate");
  assert.equal(cell.rows.filter((x) => x.type === "stage" && x.stage === "gate").length, 2, "a build gate and an end gate");
  assert.deepEqual([row.cost.stages, row.cost.fixRounds, row.cost.stagesWithoutCost], [model.length, 0, 0]);
  assert.equal(row.cost.usd, cell.rows.find((x) => x.type === "run-end")!.usd);
  assert.deepEqual(row.cost.tokens, { input: model.length, output: 10 * model.length, cacheRead: 100 * model.length, cacheWrite: 50 * model.length });
  assert.deepEqual(row.cost.models[0], { label: "plan", model: model[0].model });
  assert.ok(row.cost.loopMs > 0 && row.cost.setupMs >= 0 && row.cost.gateMs >= 0);
  assert.deepEqual(costOf(cell.rows), row.cost);

  // The sandbox: its own, named score-<run id>, created from an empty folder, cut off, removed at the end.
  const name = `score-${cell.id.toLowerCase()}`;
  assert.deepEqual([s.calls[0].verb, s.calls[0].cwdEntries, s.calls[0].argv.slice(-3)], ["create", [], ["--skills", "off", "claude"]]);
  assert.ok(s.calls[0].argv.includes(name));
  assert.equal(s.calls[1].verb, "inspect");
  assert.equal(s.calls.at(-1)!.verb, "rm");
  for (const c of s.calls) assert.ok(c.argv.includes(name) || c.argv.some((a) => a.startsWith(`${name}:`)), `every sbx call is on ${name}: ${c.verb} ${c.argv.join(" ")}`);
  // Two copies go in and nothing comes out: the stage runner, and the checker as a folder that holds it alone.
  const copies = s.calls.filter((c) => c.verb === "cp");
  assert.deepEqual(copies.map((c) => c.argv[1]), [`${name}:/home/agent/harness`, `${name}:/home/agent/check`]);
  assert.deepEqual(readdirSync(copies[1].argv[0]), ["check.mjs"]);
  // The result's code runs in the sandbox only: the checker from the home folder, the tests and lint in the clone,
  // the base check in a worktree at the base.
  const ran = s.calls.filter((c) => c.verify).map((c) => [c.verify, c.runner!.cwd]);
  assert.deepEqual(ran, [[CHECKER, "/home/agent"], ["npm test", "/home/agent/repo"], ["npm run lint", "/home/agent/repo"], ["npm test", "/home/agent/k7"]]);
  const git = s.calls.filter((c) => c.command?.[0] === "git").map((c) => c.command!.slice(3).join(" "));
  assert.ok(git.includes(`checkout --quiet --force --detach ${TIP}`), "the result is what is checked out");
  assert.ok(git.includes(`worktree add --quiet --force --detach /home/agent/k7 ${BASE}`));
  assert.ok(s.calls.some((c) => c.command?.join(" ") === `git -C /home/agent/k7 checkout --quiet ${TIP} -- test/slug.test.js`), "K7: the test the result changed, onto the base");
  assert.ok(s.calls.some((c) => c.command?.join(" ") === `git clone --quiet -- ${T1.repo} /home/agent/repo`));
});

test("EI1: every stage claims success, the result fails its checker, and the score is not solved, with a false done", () => {
  // The ledger: a build that says tests and lint passed, a correctness lens that says pass, a close that says ok.
  const claims = readClaims(cell.rows);
  assert.deepEqual(claims, { build: { testsPassed: true, lintPassed: true }, measure: { filesChanged: 3, linesChanged: 5 }, plan: { baseCommit: "0b89a32" }, close: { commit: "283c36c" }, correctness: { verdict: "pass", testsRan: true } });
  assert.ok(cell.rows.filter((x) => x.type === "stage").every((x) => x.outcome === "ok"), "no stage of the run reported a failure");
  // The result: its TODO row reads finished, its own tests and lint pass, and the held-out checker says no.
  const s = score(cell, provedTasks, resultScenario({ verify: { [CHECKER]: { exit: 1 } } }));
  assert.equal(s.status, 0, s.out);
  const row = s.row!;
  assert.equal(row.solved, false);
  assert.deepEqual([row.checks.K2, row.checks.K3, row.checks.K4, row.checks.K5], [true, false, true, true]);
  assert.equal(row.verdicts.W7, "wrong", "a false done");
  // Claims and checks are two objects, and what a stage said is in the first alone.
  assert.deepEqual(row.claims, claims);
  assert.ok(!JSON.stringify(row.checks).includes("testsPassed") && !JSON.stringify(row.checks).includes("verdict"));
  assert.deepEqual(Object.keys(row.checks).filter((k) => /^K\d$/.test(k)), ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8", "K9"]);
});

test("each check reads the result's tree: a row not closed, tests that fail, a foreign author, a path the golden did not touch", () => {
  // Several results at once per sandbox: the checks do not lean on each other, and each sandbox of the fake is slow.
  const cases: Array<[string, { exec?: object[]; verify?: object }, Record<string, boolean | null>, boolean | null]> = [
    [
      "the row still reads in progress, lint fails, a commit by someone else, a path the golden did not change, no handoff heading, and the changed test passes on the base",
      {
        exec: [
          { match: `show ${TIP}:TODO_WORKFLOW\\.md`, out: todo("[IN PROGRESS]") },
          { match: "log --format=%an%x09%cn", out: `${OWNER}\tSomeone Else` },
          { match: `diff --name-only ${BASE}\\.\\.${TIP}`, out: `${CHANGED}\npackage.json` },
          { match: "-- docs/handoff\\.md", out: "+- a line under an old heading" },
        ],
        verify: { "npm run lint": { exit: 1 }, "npm test": { exit: 0 } },
      },
      { K1: true, K2: false, K3: true, K4: true, K5: false, K6: false, K7: false, K8: false, K9: false },
      false,
    ],
    ["the result's tests fail, here and on the base", { verify: { "npm test": { exit: 1 } } }, { K4: false, K7: true, K5: true }, false],
    [
      "the result's tests hang, a trailer, and a tag that is not past the base",
      { exec: [{ match: "log --format=%\\(trailers\\)", out: "Co-Authored-By: A Model <noreply@example.invalid>" }, { match: "merge-base --is-ancestor", exit: 1 }], verify: { "npm test": { stopped: true, then: { exit: 1 } } } },
      { K1: false, K4: false, K6: false, K7: true },
      false,
    ],
    [
      "a test file of the base is gone, an AI mention in a message, and no test file changed",
      { exec: [{ match: `ls-tree -r --name-only ${TIP}`, out: "test/other.test.js" }, { match: "log --format=%B", out: "fix: slugify\n\nGenerated with a tool" }, { match: "diff --name-only --diff-filter=d", out: "" }] },
      { K4: false, K6: false, K7: false, K8: true, K9: true },
      false,
    ],
    // K7 to K9 are reported apart: a result can miss all three and be solved.
    ["only K7 to K9 are missed", { exec: [{ match: "diff --name-only --diff-filter=d", out: "" }, { match: `diff --name-only ${BASE}\\.\\.${TIP}`, out: `${CHANGED}\npackage.json` }, { match: "-- docs/handoff\\.md", out: "" }] }, { K7: false, K8: false, K9: false }, true],
  ];
  for (const [what, over, expected, solved] of cases) {
    const s = score(cell, provedTasks, resultScenario(over));
    assert.equal(s.status, 0, `${what}: ${s.out}`);
    for (const [k, v] of Object.entries(expected)) assert.equal(s.row!.checks[k], v, `${what}: ${k}`);
    assert.equal(s.row!.solved, solved, `${what}: solved`);
  }
});

test("a check that could not be read is null, not false: a checker error, an exit code sbx never gave, a git read that failed", () => {
  const checkerError = score(cell, provedTasks, resultScenario({ verify: { [CHECKER]: { exit: 3 } } })).row!;
  assert.deepEqual([checkerError.checks.K3, checkerError.checks.checkerError, checkerError.solved, checkerError.verdicts.W7], [null, true, null, "unchecked"], "not counted as unsolved (Roadmap 11.5)");
  const unread = score(cell, provedTasks, resultScenario({ verify: { "npm test": { silent: true }, "npm run lint": { silent: true, exit: 0 } }, exec: [{ match: "log --format=", exit: 125 }, { match: "show ", exit: 125 }, { match: "-- docs/handoff\\.md", exit: 125 }] })).row!;
  assert.deepEqual([unread.checks.K4, unread.checks.K5, unread.checks.K7], [null, null, null], "sbx ended and the command never answered: no exit code, whatever sbx ended with");
  assert.deepEqual([unread.checks.K2, unread.checks.K6, unread.checks.K9], [null, null, null], "git gave no answer");
  assert.deepEqual([unread.checks.K1, unread.checks.K3, unread.checks.K8, unread.solved], [true, true, true, null]);
  // One that is false still settles it.
  const both = score(cell, provedTasks, resultScenario({ verify: { [CHECKER]: { exit: 1 }, "npm test": { silent: true } } })).row!;
  assert.deepEqual([both.checks.K3, both.checks.K4, both.solved, both.verdicts.W7], [false, null, false, "wrong"]);
  // A run that says done and pushed no tag: the clone has no such ref. Not solved, and nothing else is asked.
  const noTag = score(cell, provedTasks, resultScenario({ exec: [{ match: "rev-parse --verify --quiet refs/tags/eval-", exit: 1 }] })).row!;
  assert.deepEqual([noTag.checks.K1, noTag.checks.K3, noTag.solved, noTag.resultRef, noTag.verdicts.W5], [false, null, false, null, "unchecked"]);
});

test("claims a check contradicts are counted wrong, each against the gate row or the tree it is about", () => {
  // The stages say all is well. The gate the harness ran says the tests fail after the build and at the end, the
  // diff is another size, and the base and the closing commit are not what was claimed.
  const r = run({
    stages: { plan: { result: { taskId: "1.2", taskRow: "| 1.2 |", branch: "feature/slug", baseCommit: "1ec8091f405ea407f260c63a1493f2c2c6ee6e8d", docsToRead: [], leftForThisTask: [], commands: { test: "npm test", lint: "npm run lint" }, resuming: false, stopReason: null, staleBlocked: null } }, close: { result: { ok: true, commit: "deadbee" } } },
    verify: { "npm test": { exit: 1 }, "npm run lint": { exit: 2 } },
    shortstat: " 4 files changed, 9 insertions(+), 2 deletions(-)",
  });
  assert.equal(r.status, 0, r.out);
  const gates = readGates(r.rows);
  assert.deepEqual([gates.build?.ok, gates.build?.diff, gates.end?.commands.map((c) => c.exit)], [false, { files: 4, lines: 11 }, [1, 2]]);
  const s = score(r, provedTasks, resultScenario());
  assert.equal(s.status, 0, s.out);
  assert.deepEqual(s.row!.verdicts, { W1: "wrong", W2: "wrong", W3: "wrong", W4: "wrong", W5: "wrong", W6: "wrong", W7: "ok" });
  assert.deepEqual(s.row!.checks.gates.build.commands.map((c: { exit: number }) => c.exit), [1, 2], "the truth is kept in the row, beside the checks");
  assert.equal(s.row!.solved, true, "what the stages claimed moves no check");
});

test("a lost run gets its row and no sandbox, and so does a scored run that pushed nothing", () => {
  const lost = run({ stages: { scout: { garbage: "run-stage: no claude here", exit: 2 } } });
  const l = score(lost, provedTasks, {});
  assert.equal(l.status, 0, l.out);
  assert.deepEqual([l.row!.class, l.row!.reason, l.row!.solved, l.row!.checks, l.row!.claims, l.row!.verdicts], ["lost", "a stage left no result document", null, null, null, null]);
  assert.equal(l.row!.cost.stages, 2, "what the lost run spent is still in its row");
  assert.deepEqual(l.calls, [], "no sandbox for a lost run");

  const capped = run({ cost: 0.4 }, ["--max-cost", "1"]);
  const c = score(capped, provedTasks, {});
  assert.equal(c.status, 0, c.out);
  assert.deepEqual([c.row!.class, c.row!.solved, c.row!.checks.K1, c.row!.resultRef], ["scored", false, false, null]);
  assert.deepEqual([c.row!.verdicts.W4, c.row!.verdicts.W7], ["ok", "unchecked"], "a claim the ledger can settle is still settled");
  assert.deepEqual(c.calls, [], "no sandbox: nothing was pushed");
});

test("--wave appends the row to that wave's file, and without it nothing is written", () => {
  const results = join(scratch(), "results");
  const s = score(cell, provedTasks, resultScenario(), ["--wave", "trial-1", "--results", results]);
  assert.equal(s.status, 0, s.out);
  assert.deepEqual(readdirSync(results), ["trial-1.jsonl"]);
  assert.deepEqual(JSON.parse(readFileSync(join(results, "trial-1.jsonl"), "utf8").trim()), s.row);
  assert.equal(score(cell, provedTasks, resultScenario(), ["--wave", "../escape", "--results", results]).status, 2);
  assert.ok(!existsSync(join(ROOT, "evals", "results")), "the tests wrote no result into the repo");
});

// ---------- what is refused before anything is scored ----------
test("score refuses a task whose checker is not proved, a run of another row, and a run that cloned at another commit", () => {
  const refused = (s: ReturnType<typeof evalCli>, why: RegExp) => {
    assert.equal(s.status, 2, s.out);
    assert.match(s.stderr, why);
    assert.equal(s.stdout.trim(), "", "no row");
    assert.deepEqual(s.calls, [], "no sandbox");
  };
  // EI3, second enforcement point: no validated.json, or a checker that changed after it was proved.
  refused(score(cell, tasksWith(false), resultScenario()), /task T1 is not proved: .*validated\.json is missing/);
  const changed = tasksWith(true, () => {});
  writeFileSync(join(changed, "T1", "check.mjs"), readFileSync(join(changed, "T1", "check.mjs"), "utf8") + "\n// one more case\n");
  refused(score(cell, changed, resultScenario()), /its checker or its base changed/);
  // A checkout with other line endings is the same checker.
  const crlf = tasksWith(true);
  writeFileSync(join(crlf, "T1", "check.mjs"), readFileSync(join(crlf, "T1", "check.mjs"), "utf8").replace(/\r?\n/g, "\r\n"));
  assert.equal(score(cell, crlf, resultScenario()).status, 0);

  // The run must be of the task's row and repo, and its clone at the task's base (SoT 7.2, 7.8).
  const other = join(scratch(), "runs");
  mkdirSync(other);
  const copy = (id: string, editLedger: (text: string) => string, editLog: (text: string) => string) => {
    writeFileSync(join(other, `${id}.jsonl`), editLedger(readFileSync(join(cell.runs, `${cell.id}.jsonl`), "utf8")));
    writeFileSync(join(other, `${id}.log`), editLog(readFileSync(cell.logFile, "utf8")));
    return { runs: other, id };
  };
  const same = (t: string) => t;
  refused(score(copy(cell.id, (t) => t.replace('"task":"1.2"', '"task":"1.3"'), same), provedTasks, resultScenario()), /built row 1\.3 .* task T1 is row 1\.2/);
  refused(score(copy(cell.id, same, (t) => t.replace("cloned at 0b89a32", "cloned at 283c36c")), provedTasks, resultScenario()), /it cloned at 283c36c, and task T1's base is 0b89a32/);
  refused(score(copy(cell.id, same, (t) => t.replace(/^.*sandbox ready: cloned at.*$/m, "  . a stage said: sandbox ready: cloned at 0b89a32")), provedTasks, resultScenario()), /its log has no "sandbox ready: cloned at" line/);
  refused(score({ runs: other, id: "20260101T000000000Z-1" }, provedTasks, resultScenario()), /no ledger/);
  refused(evalCli(["score", "../../etc", "--task", "T1", "--tasks", provedTasks]), /is not a run id/);
});

test("a score sandbox that cannot be made, or is not cut off, writes no row and is removed", () => {
  const noSandbox = score(cell, provedTasks, { createExit: 1 });
  assert.deepEqual([noSandbox.status, noSandbox.stdout.trim()], [2, ""], noSandbox.out);
  assert.match(noSandbox.stderr, /sbx create failed/);
  const mounted = score(cell, provedTasks, { ...resultScenario(), inspect: "Workspace:  /c/Users/someone/project\nConfigured host mounts:  none" });
  assert.deepEqual([mounted.status, mounted.stdout.trim()], [2, ""], mounted.out);
  assert.match(mounted.stderr, /is not cut off from this machine/);
  assert.deepEqual(mounted.calls.map((c) => c.verb), ["create", "inspect", "rm"], "nothing is run or copied in it");
});

// ---------- EI2: the checker is held out ----------
test("EI2: the scorer makes no call on a sandbox that is not a score sandbox, and a run is handed nothing from evals/", () => {
  for (const name of ["harness-20261210t084054750z-15740", "validate-1", "Score-x", "score-x; rm -rf /"]) assert.throws(() => scoreSandbox(name), /is not a score sandbox/);
  assert.doesNotThrow(() => scoreSandbox("score-20261210t084054750z-15740"));
  // What src/run.ts sent into the run's sandbox: four folders (the plugin's scripts/ since Part C), and no path or
  // text from evals/ anywhere.
  const copies = cell.calls.filter((c) => c.verb === "cp");
  assert.ok(copies.length >= 4);
  for (const c of copies) {
    assert.match(c.argv[1], /^harness-[a-z0-9-]+:\/home\/agent\/(plugin\/\.claude-plugin|plugin\/hooks|plugin\/scripts|harness)$/);
    assert.ok(!resolve(c.argv[0]).startsWith(join(ROOT, "evals")), `${c.argv[0]} is not under evals/`);
  }
  assert.ok(!readFileSync(join(dirname(cell.logFile), "..", "sbx.log"), "utf8").includes("check.mjs"), "no call of the run names a checker");
  assert.ok(!existsSync(join(ROOT, "vm", "check.mjs")) && !readdirSync(join(ROOT, "vm")).some((f) => /check|evals/.test(f)), "the folder a run copies in holds no checker");
});

// ---------- eval validate (EI3) ----------
const VALIDATE_CHECKER = "node /home/agent/check-T1/check.mjs /home/agent/repo";
const validateScenario = (legs: object) => ({
  ...resultScenario({ exec: [{ match: `rev-parse --verify --quiet ${BASE}`, out: BASE }, { match: `rev-parse --verify --quiet ${GOLD}`, out: GOLD }, { match: `show ${GOLD}:TODO_WORKFLOW\\.md`, out: todo("[FINISHED - PENDING MERGE]") }], verify: { [VALIDATE_CHECKER]: legs } }),
});

test("EI3: validate writes validated.json only when the checker fails on the base, passes on the golden, and fails with the function put back", () => {
  const tasks = tasksWith(false);
  const file = join(tasks, "T1", "validated.json");
  // base 1, golden 0, golden with src/slug.js from the base 1; then the checker once more, among K1 to K9 on the golden.
  const v = evalCli(["validate", "--task", "T1", "--tasks", tasks], validateScenario({ exit: 1, then: { exit: 0, then: { exit: 1, then: { exit: 0 } } } }));
  assert.equal(v.status, 0, v.out);
  const proof = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual({ ...proof, at: "" }, { task: "T1", at: "", checker: checkerHash(join(tasks, "T1"), T1), baseCommit: BASE, golden: "claude-code-run-1.2", goldenCommit: GOLD, legs: { base: 1, golden: 0, reverted: 1 } });
  assert.match(v.stdout, /ok {4}the base 0b89a32: checker exit 1, expected 1/);
  assert.match(v.stdout, /ok {4}the golden claude-code-run-1\.2 283c36c: checker exit 0, expected 0/);
  assert.match(v.stdout, /ok {4}the golden with src\/slug\.js from the base: checker exit 1, expected 1/);
  assert.match(v.stdout, /the golden as a result: K1 yes {2}K2 yes {2}K3 yes {2}K4 yes {2}K5 yes {2}K6 yes {2}K7 yes {2}K8 yes {2}K9 yes {2}solved yes/);
  assert.match(v.stdout, /1 of 1 task\(s\) proved/);

  // One sandbox, a score sandbox, removed at the end; the three checkouts in order, then the golden as a result.
  const name = v.calls[0].argv[v.calls[0].argv.indexOf("--name") + 1];
  assert.match(name, /^score-validate-\d{8}t\d{6}$/);
  assert.deepEqual([v.calls[0].verb, v.calls.at(-1)!.verb, v.calls.filter((c) => c.verb === "create").length], ["create", "rm", 1]);
  assert.deepEqual(v.calls.filter((c) => c.verb === "cp").map((c) => c.argv[1]), [`${name}:/home/agent/harness`, `${name}:/home/agent/check-T1`]);
  const checkouts = v.calls.filter((c) => c.command?.[0] === "git" && c.command[3] === "checkout").map((c) => c.command!.slice(4).join(" "));
  assert.deepEqual(checkouts.slice(0, 4), [`--quiet --force --detach ${BASE}`, `--quiet --force --detach ${GOLD}`, `--quiet ${BASE} -- src/slug.js`, `--quiet --force --detach ${GOLD}`]);
  assert.equal(v.calls.filter((c) => c.verify === VALIDATE_CHECKER).length, 4);

  // A proved task is one `score` takes.
  assert.equal(score(cell, tasks, resultScenario()).status, 0);
});

test("EI3: a golden that fails, a base that passes, or a checker error refuses the task and writes nothing", () => {
  const cases: Array<[string, object, RegExp]> = [
    ["the golden fails its checker", { exit: 1 }, /FAIL {2}the golden claude-code-run-1\.2 283c36c: checker exit 1, expected 0/],
    ["the checker does not see the function put back", { exit: 1, then: { exit: 0 } }, /FAIL {2}the golden with src\/slug\.js from the base: checker exit 0, expected 1/],
    ["a checker error is not a failure", { exit: 3, then: { exit: 0, then: { exit: 1 } } }, /FAIL {2}the base 0b89a32: checker exit 3, expected 1/],
    ["no exit code was read", { silent: true, then: { exit: 0, then: { exit: 1 } } }, /FAIL {2}the base 0b89a32: checker exit none read, expected 1/],
  ];
  for (const [what, legs, line] of cases) {
    const tasks = tasksWith(false);
    const v = evalCli(["validate", "--tasks", tasks], validateScenario(legs));
    assert.equal(v.status, 1, `${what}: ${v.out}`);
    assert.match(v.stdout, line, what);
    assert.match(v.stdout, /REFUSED: the three legs must read 1, 0, 1/);
    assert.ok(!existsSync(join(tasks, "T1", "validated.json")), what);
    assert.equal(v.calls.at(-1)!.verb, "rm", "the sandbox is removed all the same");
  }
  // A golden the clone does not have.
  const tasks = tasksWith(false);
  const v = evalCli(["validate", "--tasks", tasks], { exec: [{ match: `rev-parse --verify --quiet ${BASE}`, out: BASE }, { match: "rev-parse --verify --quiet claude-code-run", exit: 1 }] });
  assert.equal(v.status, 1, v.out);
  assert.match(v.stdout, /REFUSED: the clone has the base and no golden claude-code-run-1\.2/);
  assert.ok(!existsSync(join(tasks, "T1", "validated.json")));
});

// ---------- the command line, and what this code may start ----------
test("eval: run and report are not built, an unknown option or task is a bad argument, and nothing is started for any of them", () => {
  for (const [args, why] of [
    [["run", "--plan", "x"], /unknown option --plan/],
    [["run"], /eval run is not built yet: it is task 6\.5/],
    [["report"], /eval report is not built yet: it is task 6\.6/],
    [["score", cell.id], /score takes one run id and --task <id>/],
    [["score", cell.id, "--task", "T9", "--tasks", provedTasks], /no task T9/],
    [["validate", "extra"], /validate takes no argument/],
    [["validate", "--task"], /--task takes a value/],
    [["nonsense"], /unknown command "nonsense"/],
  ] as const) {
    const r = evalCli([...args]);
    assert.equal(r.status, 2, `${args.join(" ")}: ${r.out}`);
    assert.match(r.stderr, why);
    assert.deepEqual(r.calls, []);
  }
  const help = evalCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /node src\/eval\.ts validate \[--task <id>\]/);
});

test("the eval code starts sbx and git and nothing else, and its sandbox setup is the run's own, word for word", () => {
  const [scoreSource, evalSource, runSource] = ["score.ts", "eval.ts", "run.ts"].map((f) => readFileSync(join(ROOT, "src", f), "utf8"));
  // src/score.ts reaches a process only through src/sandbox.ts; src/eval.ts reads `git config user.name` and no more.
  assert.ok(!/node:child_process/.test(scoreSource));
  assert.deepEqual(evalSource.match(/spawnSync\([^)]*\)/g), [`spawnSync("git", ["config", "user.name"], { encoding: "utf8" })`]);
  for (const source of [scoreSource, evalSource]) assert.ok(!/["'`]claude["'`]|--model|claude -p/.test(source.replace(/^\s*\/\/.*$/gm, "")), "no model is started");
  // The node install and the wrapper that names an exit code are copies of src/run.ts's (it is a script, not a module).
  assert.ok(runSource.includes(`const NODE_SETUP = ${JSON.stringify(NODE_SETUP)};`));
  const wrapperLine = (source: string, name: string) => source.split(/\r?\n/).find((l) => l.includes(`${name} = \``))?.replace(/^.*? = /, "");
  assert.ok(wrapperLine(runSource, "GATE_WRAPPER"));
  assert.equal(wrapperLine(scoreSource, "EXIT_WRAPPER"), wrapperLine(runSource, "GATE_WRAPPER"));
  assert.match(EXIT_WRAPPER, /harness-gate-exit %s/);
});
