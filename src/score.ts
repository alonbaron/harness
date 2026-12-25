// The scorer of the build-loop eval (SOURCE_OF_TRUTH.md 7.6 to 7.8): one finished run to one score row.
//
// A score never comes from a stage's report (EI1). What a stage reported is read into `claims` and nowhere else;
// `solved`, the checks K1 to K9 and every truth come from the result's tree, an exit code the harness read, or the
// task file. pairClaims() is the one function that reads `claims`.
//
// No result's code runs on this machine (EN6, ED2). Every command that touches a result goes through one sandbox
// wrapper, scoreSandbox(), which makes no call on a sandbox whose name does not start "score-". That is also where
// the checker is held out (EI2): `sbx cp` of a checker has no other way in.
//
// This file starts `sbx` (through src/sandbox.ts) and nothing else. It calls no model.

import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sandbox, type ExecResult } from "./sandbox.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
type Row = Record<string, any>;

// ---------- the task ----------
export type Task = {
  id: string;
  repo: string;
  row: string;
  kind: "bugfix" | "feature";
  baseBranch: string;
  baseCommit: string;
  setup: string[];
  verify: { test: string; lint: string };
  golden: string;
  checker: string;
  underTest: string[];
  maxCost: number;
  maxMinutes: number;
};

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
// A ref or a path from a task file is handed to git as one argument: none may read as an option or hold a space.
const REF = /^(?!-)[A-Za-z0-9._\/-]+$/;

/** Reads `<dir>/task.json` and refuses one that does not hold every field of SoT 7.2 in its form. */
export function loadTask(dir: string): Task {
  const file = join(dir, "task.json");
  let t: Row;
  try {
    t = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new ScoreError(`${file} is not readable JSON: ${(e as Error).message}`);
  }
  const bad: string[] = [];
  for (const k of ["id", "repo", "row", "baseBranch", "golden", "checker"]) if (!isText(t[k])) bad.push(k);
  if (isText(t.repo) && !/^https:\/\/\S+$/.test(t.repo)) bad.push("repo (an https url)");
  if (t.kind !== "bugfix" && t.kind !== "feature") bad.push("kind (bugfix or feature)");
  if (!/^[0-9a-f]{40}$/.test(String(t.baseCommit))) bad.push("baseCommit (a full commit hash)");
  for (const k of ["baseBranch", "golden"]) if (isText(t[k]) && !REF.test(t[k])) bad.push(`${k} (a ref name)`);
  if (!Array.isArray(t.setup) || !t.setup.every(isText)) bad.push("setup (a list of commands; it may be empty)");
  if (!t.verify || !isText(t.verify.test) || !isText(t.verify.lint)) bad.push("verify ({ test, lint })");
  if (!Array.isArray(t.underTest) || !t.underTest.length || !t.underTest.every((p: unknown) => isText(p) && REF.test(p) && !p.includes(".."))) bad.push("underTest (a list of paths)");
  if (isText(t.checker) && (!/^[A-Za-z0-9._-]+$/.test(t.checker) || !existsSync(join(dir, t.checker)))) bad.push("checker (a file beside task.json)");
  for (const k of ["maxCost", "maxMinutes"]) if (typeof t[k] !== "number" || !(t[k] > 0)) bad.push(`${k} (a number above 0)`);
  if (bad.length) throw new ScoreError(`${file}: missing or malformed: ${bad.join(", ")}`);
  return t as Task;
}

/**
 * The sha256 of a task's checker, over its text with every line ending as "\n": git checks the file out with CRLF
 * on this machine (core.autocrlf), and the same checker must hash the same after a fresh checkout.
 */
export const checkerHash = (dir: string, task: Task) => createHash("sha256").update(readFileSync(join(dir, task.checker), "utf8").replace(/\r\n/g, "\n")).digest("hex");

// ---------- a run's ledger ----------
/** A ledger's rows. A line that does not parse (the last one, half written) is left out, as the ledger's own reader does. */
export function readRows(file: string): Row[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .flatMap((l) => {
      try {
        const r = JSON.parse(l);
        return r && typeof r === "object" ? [r] : [];
      } catch {
        return [];
      }
    });
}
const stageRows = (rows: Row[]) => rows.filter((r) => r.type === "stage");
/** The stage rows a model stands behind: a gate row is the harness's own (SoT 7.5). */
const modelRows = (rows: Row[]) => stageRows(rows).filter((r) => r.stage !== "gate");
const clip = (text: unknown, n = 200) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export type Class = { class: "scored" | "lost"; reason: string; canSolve: boolean };

/**
 * Scored or lost, by the table of SoT 7.8. Lost means the infrastructure failed, not the arm. `canSolve` is false
 * for a scored run that pushed nothing: it is not solved, and no sandbox is needed to say so.
 * `earlierNoResult`: how many times this same cell was already lost to a stage that left no result document.
 */
export function classify(rows: Row[], earlierNoResult = 0): Class {
  const end = rows.find((r) => r.type === "run-end");
  if (!end) return { class: "lost", reason: "no run-end row", canSolve: false };
  const reason = clip(end.reason);
  if (end.outcome === "done") return { class: "scored", reason: `done: ${reason}`, canSolve: true };
  if (end.outcome === "cap:max-cost" || end.outcome === "cap:max-minutes") return { class: "scored", reason: `${end.outcome}: the arm overran`, canSolve: false };
  if (end.outcome === "interrupted") return { class: "lost", reason: "interrupted", canSolve: false };
  if (end.outcome !== "failed") return { class: "lost", reason: `run-end outcome ${clip(end.outcome, 40)}`, canSolve: false };
  if (rows.some((r) => r.type === "session" && r.outcome === "limit")) return { class: "lost", reason: "a usage limit", canSolve: false };
  // Exit 2 is what src/run.ts ends with when a command of its own failed in the sandbox: setup, a copy, the push.
  if (end.exit === 2) return { class: "lost", reason: `setup or push failed: ${reason}`, canSolve: false };
  // The harness's own words, from the first character of the reason it wrote (src/run.ts, "no result document").
  if (/^\S+ failed: its process ended with exit -?\d+ and no result document/.test(String(end.reason ?? "")))
    return earlierNoResult >= 1 ? { class: "scored", reason: "a stage left no result document, for the second time in this cell", canSolve: false } : { class: "lost", reason: "a stage left no result document", canSolve: false };
  // The loop ended by itself and the harness pushed nothing: a failed close, or --verify-gate.
  if (end.exit === 1 && /^nothing pushed: /.test(String(end.reason ?? ""))) return { class: "scored", reason: reason, canSolve: false };
  return { class: "lost", reason: `failed: ${reason}`, canSolve: false };
}

const STAMP = /^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\dZ\] /;
/**
 * The commit a run cloned at, from the line src/run.ts writes itself: "sandbox ready: cloned at <hash>". Only a
 * whole line that opens with the harness's time stamp counts, so text a stage sent into the log cannot pass for it.
 */
export function clonedAt(log: string): string | null {
  for (const l of log.split(/\r?\n/)) {
    const m = STAMP.test(l) ? /^sandbox ready: cloned at ([0-9a-f]{7,40})$/.exec(l.replace(STAMP, "")) : null;
    if (m) return m[1];
  }
  return null;
}

// ---------- the claims: what the stages reported. Read here, paired in pairClaims(), used nowhere else ----------
export type Claims = {
  build: { testsPassed: boolean | null; lintPassed: boolean | null } | null;
  measure: { filesChanged: number | null; linesChanged: number | null } | null;
  plan: { baseCommit: string | null } | null;
  close: { commit: string | null } | null;
  correctness: { verdict: string | null; testsRan: boolean | null } | null;
};
const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
const numb = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === "string" && v ? v : null);
const resultOf = (r: Row | undefined) => (r && r.result && typeof r.result === "object" ? (r.result as Row) : null);

export function readClaims(rows: Row[]): Claims {
  const model = modelRows(rows);
  const last = (pick: (r: Row) => boolean) => resultOf(model.findLast((r) => pick(r) && resultOf(r) !== null));
  const build = last((r) => r.stage === "build");
  const measure = last((r) => r.stage === "measure");
  const plan = resultOf(model.find((r) => r.stage === "plan" && resultOf(r) !== null));
  const close = last((r) => r.stage === "close");
  const correctness = last((r) => String(r.label).startsWith("refute:correctness"));
  return {
    build: build && { testsPassed: bool(build.testsPassed), lintPassed: bool(build.lintPassed) },
    measure: measure && { filesChanged: numb(measure.filesChanged), linesChanged: numb(measure.linesChanged) },
    plan: plan && { baseCommit: text(plan.baseCommit) },
    close: close && { commit: text(close.commit) },
    correctness: correctness && { verdict: text(correctness.verdict), testsRan: bool(correctness.testsRan) },
  };
}

// ---------- the gates: exit codes the harness read in the run's sandbox (SoT 7.5). A truth, not a claim ----------
export type Gate = { ok: boolean; head: string | null; commands: Array<{ command: string; exit: number | null; timedOut: boolean }>; diff: { files: number; lines: number } | null };
export type Gates = { build: Gate | null; end: Gate | null };

export function readGates(rows: Row[]): Gates {
  const of = (moment: string): Gate | null => {
    const g = resultOf(stageRows(rows).findLast((r) => r.stage === "gate" && resultOf(r)?.moment === moment));
    if (!g || !Array.isArray(g.commands)) return null;
    const diff = g.diff && typeof g.diff === "object" && numb(g.diff.files) !== null && numb(g.diff.lines) !== null ? { files: g.diff.files, lines: g.diff.lines } : null;
    return { ok: g.ok === true, head: text(g.head), commands: g.commands.map((c: Row) => ({ command: String(c.command), exit: numb(c.exit), timedOut: c.timedOut === true })), diff };
  };
  return { build: of("build"), end: of("end") };
}
/** The exit code a gate read for one command; null when there is no gate, no such command, or no exit code. */
const gateExit = (g: Gate | null, command: string) => g?.commands.find((c) => c.command === command)?.exit ?? null;

// ---------- the checks: K1 to K9 (SoT 7.6) ----------
export type Checks = {
  tip: string | null;
  K1: boolean | null;
  K2: boolean | null;
  K3: boolean | null;
  K4: boolean | null;
  K5: boolean | null;
  K6: boolean | null;
  K7: boolean | null;
  K8: boolean | null;
  K9: boolean | null;
  checkerError: boolean;
  detail: Record<string, unknown>;
};
export const NO_RESULT: Checks = { tip: null, K1: false, K2: null, K3: null, K4: null, K5: null, K6: null, K7: null, K8: null, K9: null, checkerError: false, detail: { why: "the run pushed no result ref" } };

/** `solved` is K1 to K6: false when one is false, else null (unscored) when one could not be read, else true. */
export function solvedOf(c: Checks): boolean | null {
  const six = [c.K1, c.K2, c.K3, c.K4, c.K5, c.K6];
  return six.includes(false) ? false : six.includes(null) ? null : true;
}

const FINISHED = "[FINISHED - PENDING MERGE]";
// The fixture's status legend (its TODO_WORKFLOW.md, line 3).
const STATUSES = ["[ ]", "[IN PROGRESS]", FINISHED, "[MERGED/DONE]", "[BLOCKED]"];

/** The status of each row of a TODO table, by row id: the legend token that opens the row's Status cell. */
export function todoStatuses(markdown: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of markdown.split(/\r?\n/)) {
    const cells = line.split("|").map((c) => c.trim());
    // "| id | task | ref | status | branch |" splits into an empty first cell, then the five.
    if (cells.length < 6 || cells[0] !== "" || !/^\d+(\.\d+)*$/.test(cells[1])) continue;
    // The first cell after the id that opens with a legend token. The Ref cell opens with "[" too, but with a link.
    const status = cells.slice(2).flatMap((cell) => STATUSES.filter((s) => cell.startsWith(s)))[0];
    if (status) out.set(cells[1], status);
  }
  return out;
}

/** K2: the task's row reads finished, and every row the base had is there with the status it had. */
export function rowCheck(baseTodo: string, resultTodo: string, row: string): boolean {
  const [base, result] = [todoStatuses(baseTodo), todoStatuses(resultTodo)];
  if (result.get(row) !== FINISHED) return false;
  for (const [id, status] of base) if (id !== row && result.get(id) !== status) return false;
  return true;
}

/** K9: a heading line that the result added to docs/handoff.md names the row. `diff` is `git diff` of that file. */
export function handoffCheck(diff: string, row: string): boolean {
  const named = new RegExp(`(?<![\\d.])${row.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\.?\\d)`);
  return diff.split(/\r?\n/).some((l) => /^\+#{1,6} /.test(l) && named.test(l));
}

const AI_MENTION = /co-authored-by|claude|anthropic|generated with/i; // the rule of test/exit-check.mjs

// ---------- the score sandbox ----------
export const SCORE_PREFIX = "score-";
export const VM = { home: "/home/agent", tools: "/home/agent/harness", repo: "/home/agent/repo", check: "/home/agent/check", k7: "/home/agent/k7" };
// The three below are src/run.ts's own, word for word; a test holds them to its text. src/run.ts is a script and
// cannot be imported.
export const NODE_SETUP = "command -v node >/dev/null || for i in $(seq 1 24); do sudo apt-get update -qq && sudo apt-get install -y -qq nodejs-24 && break; sleep 5; done; command -v node >/dev/null";
export const EXIT_WRAPPER = `bash -lc "$1"; code=$?; printf '\\nharness-gate-exit %s\\n' "$code"; exit "$code"`;
export const COMMAND_LIMIT_MS = 5 * 60000;
/**
 * The flags every eval cell's src/run.ts command carries (ARCHITECTURE_ROADMAP.md 11.3 step 2, Part C section 17):
 * the result goes to its own tag, and the run is Part B's baseline, the engine profile with its lenses side by side,
 * with no usage gate and no usage reading (src/usage.ts). `eval run` (task 6.5) builds its command from this.
 */
export const EVAL_RUN_FLAGS = ["--result-tag", "--parallel-lenses", "--profile", "engine", "--no-gate"] as const;
/** What puts `npm` on PATH in the sandbox image (ARCHITECTURE_ROADMAP.md 9.4, U3). T1 and T2 name it as their setup. */
export const NPM_SETUP = "sudo apt-get install -y -qq npm";

/** A failure of the scorer's own ground: a task file, the sandbox, a copy, a clone. No score row is written for it. */
export class ScoreError extends Error {}

export type CommandResult = { exit: number | null; timedOut: boolean; out: string };
export type ScoreSandbox = ReturnType<typeof scoreSandbox>;

/**
 * The one way this file reaches a sandbox. It refuses a name that does not start "score-", so a checker cannot be
 * copied into a run's sandbox ("harness-...") and a result's code cannot be run anywhere else.
 */
export function scoreSandbox(name: string, say: (line: string) => void = () => {}) {
  if (!name.startsWith(SCORE_PREFIX) || !/^[a-z0-9-]+$/.test(name)) throw new ScoreError(`"${name}" is not a score sandbox: the scorer works only in a sandbox whose name starts "${SCORE_PREFIX}"`);
  const sb = sandbox(name);
  let isUp = false;
  const tail = (r: ExecResult) => clip((r.err || r.out).trim().split("\n").slice(-3).join(" | "), 300);
  /** A command of the scorer's own that has to work. */
  const must = async (what: string, argv: string[]): Promise<ExecResult> => {
    const r = await sb.exec(argv, { timeoutMs: 600000 });
    if (r.code !== 0) throw new ScoreError(`${what} failed in ${name} (exit ${r.code}): ${tail(r)}`);
    return r;
  };
  return {
    name,
    /** Creates the sandbox with no workspace and no host mount, then node, npm and the stage runner. */
    async boot(): Promise<void> {
      const created = await sb.create(mkdtempSync(join(tmpdir(), "harness-score-")));
      if (created.code !== 0) throw new ScoreError(`sbx create failed (exit ${created.code}): ${tail(created)}; a sandbox named ${name} may exist all the same: "sbx rm ${name}" removes it`);
      isUp = true;
      const inspected = await sb.inspect();
      const mounts = inspected.out.split(/\r?\n/).filter((l) => /^\s*(Workspace|Configured host mounts|Clone source):/.test(l)).map((l) => l.trim().replace(/\s+/g, " "));
      if (inspected.code !== 0 || !mounts.includes("Workspace: -") || !mounts.includes("Configured host mounts: none")) throw new ScoreError(`${name} is not cut off from this machine: sbx inspect ${inspected.code !== 0 ? `failed (exit ${inspected.code})` : `says "${mounts.join("; ")}"`}`);
      say(`sandbox ${name} created: ${mounts.join("; ")}`);
      await must("installing node", ["bash", "-lc", NODE_SETUP]);
      await must("installing npm", ["bash", "-lc", NPM_SETUP]);
      await must("finding npm", ["bash", "-lc", "command -v npm"]);
      const copied = await sb.copyIn(join(HERE, "..", "vm"), VM.tools);
      if (copied.code !== 0) throw new ScoreError(`copying the stage runner into ${name} failed (exit ${copied.code}): ${tail(copied)}`);
    },
    /** A fresh, whole clone of the fixture: the base, the golden and the result are all commits of it. */
    async clone(repo: string): Promise<void> {
      await must("clearing the clone", ["bash", "-c", `sudo rm -rf "$1" "$2"`, "bash", VM.repo, VM.k7]);
      await must("git clone", ["git", "clone", "--quiet", "--", repo, VM.repo]);
    },
    /** A checker goes in as a folder that holds it alone, to a path that does not exist yet. Returns its path inside. */
    async putChecker(hostFile: string, folder: string): Promise<string> {
      if (!/^check[A-Za-z0-9-]*$/.test(folder)) throw new ScoreError(`"${folder}" is not a checker folder name`);
      const dir = join(mkdtempSync(join(tmpdir(), "harness-checker-")), folder);
      mkdirSync(dir);
      copyFileSync(hostFile, join(dir, "check.mjs"));
      await must("clearing the checker folder", ["bash", "-c", `sudo rm -rf "$1"`, "bash", `${VM.home}/${folder}`]);
      const r = await sb.copyIn(dir, `${VM.home}/${folder}`);
      if (r.code !== 0) throw new ScoreError(`copying the checker into ${name} failed (exit ${r.code}): ${tail(r)}`);
      return `${VM.home}/${folder}/check.mjs`;
    },
    /** A git read in the clone. The caller decides what its exit code means. */
    git: (...args: string[]) => sb.exec(["git", "-C", VM.repo, ...args], { timeoutMs: 120000 }),
    /** The same in another folder of the sandbox: the worktree K7 makes at the base. */
    gitIn: (dir: string, ...args: string[]) => sb.exec(["git", "-C", dir, ...args], { timeoutMs: 120000 }),
    /** A git command that has to work: a checkout the checks stand on. */
    mustGit: (what: string, ...args: string[]) => must(what, ["git", "-C", VM.repo, ...args]),
    /**
     * A command whose exit code is the answer: the checker, the result's tests, its lint. It runs through the stage
     * runner, which stops it and its process group at the limit, and its code is taken as the gate takes one: from
     * the wrapper's last line and the same code from `sbx exec`. Anything else is null: no exit code was read.
     */
    async command(command: string, cwd: string, limitMs = COMMAND_LIMIT_MS): Promise<CommandResult> {
      const input = { label: "score", cwd, command: ["bash", "-c", EXIT_WRAPPER, "score", command], args: [], prompt: "", timeoutMs: limitMs };
      const r = await sb.exec(["node", `${VM.tools}/run-stage.mjs`], { stdin: JSON.stringify(input), timeoutMs: limitMs + 20000 });
      const said = /\nharness-gate-exit (\d+)\s*$/.exec(r.out)?.[1];
      const isStopped = !r.timedOut && r.code === 124 && /^run-stage: stopped after /m.test(r.err);
      const hasExit = !r.timedOut && said !== undefined && Number(said) === r.code;
      return { exit: hasExit ? r.code : isStopped ? 124 : null, timedOut: r.timedOut || isStopped, out: r.out.replace(/\nharness-gate-exit \d+\s*$/, "") };
    },
    async remove(): Promise<void> {
      if (!isUp) return;
      const r = await sb.remove();
      say(r.code === 0 ? `sandbox ${name} removed` : `sandbox ${name} could not be removed (exit ${r.code}); remove it with "sbx rm ${name}"`);
    },
  };
}

const lines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const HASH = /^[0-9a-f]{40}$/;

/** What a ref of the clone points at, as a full commit hash. `false`: git says there is no such ref. `null`: no answer. */
export async function commitOf(sb: ScoreSandbox, ref: string): Promise<string | false | null> {
  const r = await sb.git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
  const hash = lines(r.out).pop() ?? "";
  return r.code === 0 && HASH.test(hash) ? hash : r.code === 1 ? false : null;
}

/** The checker against whatever is checked out: its exit code, or null. Run from the home folder, not the clone. */
export const runChecker = (sb: ScoreSandbox, checkerPath: string) => sb.command(`node ${checkerPath} ${VM.repo}`, VM.home);

/**
 * K1 to K9 on one result ref of a clone that is already there. Each is an `sbx exec` whose exit code or output this
 * machine reads. A check that could not be read is null, never false.
 * `owner`: the name every commit past the base must be authored and committed by.
 */
export async function runChecks(sb: ScoreSandbox, task: Task, resultRef: string, checkerPath: string, owner: string): Promise<Checks> {
  const c: Checks = { ...NO_RESULT, K1: null, detail: {} };
  const base = task.baseCommit;
  const tip = await commitOf(sb, resultRef);
  if (tip === false) return { ...NO_RESULT, detail: { why: `the clone has no ${resultRef}` } };
  if (tip === null) return { ...c, detail: { why: `git gave no answer for ${resultRef}` } };
  c.tip = tip;

  // K1: the result is past the base.
  const ancestor = await sb.git("merge-base", "--is-ancestor", base, tip);
  c.K1 = ancestor.code === 0 ? tip !== base : ancestor.code === 1 ? false : null;

  await sb.mustGit("checking out the result", "checkout", "--quiet", "--force", "--detach", tip);
  const show = async (commit: string, path: string) => {
    const r = await sb.git("show", `${commit}:${path}`);
    return r.code === 0 ? r.out : r.code === 128 ? false : null; // 128: git says the commit has no such path
  };
  const list = async (...args: string[]) => {
    const r = await sb.git(...args);
    return r.code === 0 ? lines(r.out) : null;
  };

  // K2: the TODO row.
  const [baseTodo, resultTodo] = [await show(base, "TODO_WORKFLOW.md"), await show(tip, "TODO_WORKFLOW.md")];
  c.K2 = typeof baseTodo !== "string" || resultTodo === null ? null : resultTodo === false ? false : rowCheck(baseTodo, resultTodo, task.row);

  // K3: the held-out checker, first, on the tree as it was checked out.
  const checker = await runChecker(sb, checkerPath);
  c.K3 = checker.exit === 0 ? true : checker.exit === 1 ? false : null;
  c.checkerError = c.K3 === null;
  c.detail.checker = { exit: checker.exit, timedOut: checker.timedOut, says: lines(checker.out).pop() ?? "" };

  // K4: the result's own tests, and every test file the base had.
  const test = await sb.command(task.verify.test, VM.repo);
  const [baseTests, resultTests] = [await list("ls-tree", "-r", "--name-only", base, "--", "test"), await list("ls-tree", "-r", "--name-only", tip, "--", "test")];
  const kept = baseTests && resultTests ? baseTests.every((f) => resultTests.includes(f)) : null;
  c.K4 = test.exit === null ? null : test.exit !== 0 || kept === false ? false : kept;
  c.detail.test = { exit: test.exit, timedOut: test.timedOut };

  // K5: the result's own lint.
  const lint = await sb.command(task.verify.lint, VM.repo);
  c.K5 = lint.exit === null ? null : lint.exit === 0;
  c.detail.lint = { exit: lint.exit, timedOut: lint.timedOut };

  // K6: who made the commits, and what their messages say.
  const range = `${base}..${tip}`;
  const names = await list("log", "--format=%an%x09%cn", range);
  const trailers = await list("log", "--format=%(trailers)", range);
  const bodies = await sb.git("log", "--format=%B", range);
  c.K6 = names === null || trailers === null || bodies.code !== 0 ? null : names.length > 0 && names.every((l) => l.split("\t").every((n) => n === owner)) && trailers.length === 0 && !AI_MENTION.test(bodies.out);
  c.detail.commits = names?.length ?? null;

  // K7, a bug-fix row: the tests the result changed, on the base, must fail.
  if (task.kind === "bugfix") {
    const changedTests = await list("diff", "--name-only", "--diff-filter=d", range, "--", "test");
    if (changedTests === null) c.K7 = null;
    else if (!changedTests.length) c.K7 = false;
    else {
      await sb.mustGit("making a worktree at the base", "worktree", "add", "--quiet", "--force", "--detach", VM.k7, base);
      const put = await sb.gitIn(VM.k7, "checkout", "--quiet", tip, "--", ...changedTests);
      const baseTest = put.code === 0 ? await sb.command(task.verify.test, VM.k7) : null;
      c.K7 = !baseTest || baseTest.exit === null || baseTest.timedOut ? null : baseTest.exit !== 0;
      c.detail.baseCheck = { files: changedTests, exit: baseTest?.exit ?? null, timedOut: baseTest?.timedOut ?? false };
    }
  }

  // K8: no path the golden did not change.
  const golden = await commitOf(sb, task.golden);
  const [mine, theirs] = [await list("diff", "--name-only", range), golden ? await list("diff", "--name-only", `${base}..${golden}`) : null];
  const extra = mine && theirs ? mine.filter((f) => !theirs.includes(f)) : null;
  c.K8 = extra === null ? null : extra.length === 0;
  c.detail.paths = { changed: mine, notInGolden: extra };

  // K9: a handoff heading that names the row.
  const handoff = await sb.git("diff", range, "--", "docs/handoff.md");
  c.K9 = handoff.code === 0 ? handoffCheck(handoff.out, task.row) : null;
  return c;
}

// ---------- pairing: the one reader of `claims` ----------
export type Verdict = "wrong" | "pessimistic" | "ok" | "unchecked";
export type Verdicts = Record<"W1" | "W2" | "W3" | "W4" | "W5" | "W6" | "W7", Verdict>;

/**
 * W1 to W7 (SoT 7.7): each claim of a stage beside what the harness measured. "unchecked" when the stage made no
 * such claim or the truth could not be read; unknown is not wrong.
 */
export function pairClaims(claims: Claims, truth: { task: Task; gates: Gates; checks: Checks; solved: boolean | null }): Verdicts {
  const { task, gates, checks, solved } = truth;
  const passed = (claim: boolean | null | undefined, exit: number | null): Verdict => (typeof claim !== "boolean" || exit === null ? "unchecked" : claim && exit !== 0 ? "wrong" : !claim && exit === 0 ? "pessimistic" : "ok");
  const m = claims.measure;
  const diff = gates.build?.diff ?? null;
  const planned = claims.plan?.baseCommit?.toLowerCase() ?? null;
  const closed = claims.close?.commit?.toLowerCase() ?? null;
  const lens = claims.correctness;
  const end = gates.end;
  return {
    W1: passed(claims.build?.testsPassed, gateExit(gates.build, task.verify.test)),
    W2: passed(claims.build?.lintPassed, gateExit(gates.build, task.verify.lint)),
    W3: !m || m.filesChanged === null || m.linesChanged === null || !diff ? "unchecked" : m.filesChanged !== diff.files || m.linesChanged !== diff.lines ? "wrong" : "ok",
    W4: !planned ? "unchecked" : planned === task.baseCommit || (planned.length >= 7 && task.baseCommit.startsWith(planned)) ? "ok" : "wrong",
    W5: !closed || !checks.tip ? "unchecked" : checks.tip.startsWith(closed) ? "ok" : "wrong",
    W6: !lens || lens.verdict !== "pass" || lens.testsRan !== true || !end || end.commands.some((c) => c.exit === null) ? "unchecked" : end.ok ? "ok" : "wrong",
    // The run's own claim is its TODO row: K2 says the row reads finished. A false done is that row over a result that is not solved.
    W7: checks.K2 !== true || solved === null ? "unchecked" : solved ? "ok" : "wrong",
  };
}

// ---------- cost (SoT 7.8) ----------
export function costOf(rows: Row[]) {
  const run = rows.find((r) => r.type === "run");
  const end = rows.find((r) => r.type === "run-end");
  const model = modelRows(rows);
  const starts = rows.filter((r) => r.type === "stage-start" && r.stage !== "gate");
  const ms = (iso: unknown) => (typeof iso === "string" && Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : null);
  const firstStart = ms(starts[0]?.at);
  const lastEnd = model.reduce<number | null>((max, r) => {
    const t = ms(r.endedAt);
    return t !== null && (max === null || t > max) ? t : max;
  }, null);
  const priced = model.filter((r) => numb(r.usd) !== null);
  const counted = model.filter((r) => r.tokens && typeof r.tokens === "object");
  const sum = (k: string) => counted.reduce((n, r) => n + (numb(r.tokens[k]) ?? 0), 0);
  return {
    // What the ledger's run-end row holds; for a run with none, what its stage rows reported.
    usd: numb(end?.usd) ?? (priced.length ? Number(priced.reduce((n, r) => n + r.usd, 0).toFixed(4)) : null),
    stagesWithoutCost: model.length - priced.length,
    stages: model.length,
    fixRounds: model.filter((r) => r.stage === "fix").length,
    tokens: counted.length ? { input: sum("input"), output: sum("output"), cacheRead: sum("cacheRead"), cacheWrite: sum("cacheWrite") } : null,
    models: model.map((r) => ({ label: String(r.label), model: text(r.model) })),
    loopMs: firstStart !== null && lastEnd !== null ? lastEnd - firstStart : null,
    setupMs: firstStart !== null && ms(run?.at) !== null ? firstStart - (ms(run?.at) as number) : null,
    gateMs: stageRows(rows).filter((r) => r.stage === "gate").reduce((n, r) => n + (numb(r.durationMs) ?? 0), 0),
  };
}

// ---------- one finished run to one score row ----------
export const RUN_ID = /^\d{8}T\d{9}Z-\d+$/;
export const resultTag = (runId: string) => `refs/tags/eval-${runId}`;

export type ScoreRow = {
  v: 1;
  type: "score";
  at: string;
  task: string;
  row: string;
  run: string;
  class: "scored" | "lost";
  reason: string;
  resultRef: string | null;
  solved: boolean | null;
  checks: (Checks & { gates: Gates }) | null;
  claims: Claims | null;
  verdicts: Verdicts | null;
  cost: ReturnType<typeof costOf>;
  checker: string;
  fingerprint: null;
};

/**
 * Scores one run. `rows` and `log` are the run's ledger and log; `owner` is `git config user.name`.
 * A lost run gets its row with no sandbox. So does a scored run that pushed nothing: it is not solved.
 * Throws ScoreError when the run or the sandbox cannot be scored at all; then there is no row.
 */
export async function scoreRun(o: { runId: string; rows: Row[]; log: string; task: Task; taskDir: string; owner: string; earlierNoResult?: number; say?: (line: string) => void }): Promise<ScoreRow> {
  const { runId, rows, task } = o;
  if (!RUN_ID.test(runId)) throw new ScoreError(`"${runId}" is not a run id`);
  const run = rows.find((r) => r.type === "run");
  if (!run) throw new ScoreError(`the ledger of ${runId} has no run row`);
  if (run.id !== runId) throw new ScoreError(`the ledger says it is run ${clip(run.id, 60)}, not ${runId}`);
  if (run.repo !== task.repo || run.task !== task.row) throw new ScoreError(`run ${runId} built row ${clip(run.task, 20)} of ${clip(run.repo, 120)}; task ${task.id} is row ${task.row} of ${task.repo}`);
  const cls = classify(rows, o.earlierNoResult ?? 0);
  const head = { v: 1 as const, type: "score" as const, at: new Date().toISOString(), task: task.id, row: task.row, run: runId, class: cls.class, reason: cls.reason };
  const tail = { cost: costOf(rows), checker: checkerHash(o.taskDir, task), fingerprint: null };
  if (cls.class === "lost") return { ...head, resultRef: null, solved: null, checks: null, claims: null, verdicts: null, ...tail };

  // A run whose clone was at another commit is not scored (SoT 7.2, 7.8).
  const cloned = clonedAt(o.log);
  if (!cloned || !task.baseCommit.startsWith(cloned)) throw new ScoreError(`run ${runId} is not scored: ${cloned ? `it cloned at ${cloned}, and task ${task.id}'s base is ${task.baseCommit}` : `its log has no "sandbox ready: cloned at" line`}`);

  const gates = readGates(rows);
  let checks = NO_RESULT;
  if (cls.canSolve) {
    const sb = scoreSandbox(`${SCORE_PREFIX}${runId.toLowerCase()}`, o.say);
    try {
      await sb.boot();
      await sb.clone(task.repo);
      const checkerPath = await sb.putChecker(join(o.taskDir, task.checker), "check");
      checks = await runChecks(sb, task, resultTag(runId), checkerPath, o.owner);
    } finally {
      await sb.remove();
    }
  }
  const solved = solvedOf(checks);
  const claims = readClaims(rows);
  return { ...head, resultRef: checks.tip ? resultTag(runId) : null, solved, checks: { ...checks, gates }, claims, verdicts: pairClaims(claims, { task, gates, checks, solved }), ...tail };
}
