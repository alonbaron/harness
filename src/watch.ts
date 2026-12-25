#!/usr/bin/env node
// watch: runs src/run.ts and starts it again after a usage limit, once the 5-hour window has room.
//
//   node src/watch.ts [--max-restarts 3] [--dry-run] -- <src/run.ts arguments>
//
// What it does, in order:
//   1. takes <runs>/watch.lock (the --runs of the run, else runs/): one watchdog at a time. A lock whose pid is
//      gone is taken over; a live one ends the watchdog with exit 2
//   2. asks the usage gate (src/usage.ts) for the run's rows and profile (--profile, else --config's), and waits while it says wait: until
//      resets_at + 2 min, or 10 minutes when no reset time is known. Unknown (no reading) starts the run
//   3. starts node src/run.ts with the arguments, its output shown here as it comes and kept
//   4. by how it ended:
//        exit 0                                     done; the watchdog exits 0
//        exit 2, or exit 1 with no limit line       stop: bad arguments, a failed run or a failed close; exit 1
//        exit 1 with "usage or rate limit hit"      wait until resets_at + 2 min (no reset time: poll the gate every
//                                                   10 minutes, up to 5 h 2 min after the limit), then restart;
//                                                   a gate that says ok right after it (a throttle): restart at once
//        exit 4 (a cap), 130 (interrupted), 3       restart once the gate allows
//                                                   (the run's own gate said wait)
//      A restart takes the run's arguments with --branch, --task and --tasks replaced by the branch and row on the
//      last "resume:" line that run printed, so the loop resumes from its .build-loop state. With no such line
//      (nothing was pushed) it starts the same arguments again. HARNESS_RESUMED_FROM tells the new run the id of
//      the one it follows, for the session log.
//      A --tasks n run resumed on the row it was cut on builds that row only. When that run exits 0, the rows closed
//      so far (each run's "rows closed: <k>" line, summed) are taken off n, and with rows left the first arguments
//      start again with --tasks <left>. That start is a restart too.
//   5. after --max-restarts restarts (default 3) it stops with exit 1.
// --dry-run asks the gate and prints the command it would start, and starts nothing (no lock either).
// The watchdog never pushes, merges or touches a branch: the run does its own pushes. It reads only what the run
// printed, never a ledger field (SoT PI6).
//
// SIGINT or SIGTERM to the watchdog stops its run, waits for it and restarts nothing; a second one does not wait.
//
// Exit codes: 0 the run finished; 1 the watchdog gave up or the run failed; 2 bad arguments or another watchdog;
// 130 the watchdog was stopped by a signal.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { canStart, DEFAULT_RUNS, type GateResult } from "./usage.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const RUN_TS = join(HERE, "run.ts");
export const POLL_MS = 10 * 60000;
export const AFTER_RESET_MS = 2 * 60000;
export const WINDOW_MS = 5 * 3600000 + AFTER_RESET_MS;
// The line src/run.ts says when a stage hit a usage limit (its Stop "limit"), and the run's last line. Both start
// right after the timestamp say() puts first, where no stage's text can be.
const LIMIT_LINE = /^\[[^\]]+\] usage or rate limit hit during /m;
const END_LINE = /^\[[^\]]+\] run (?:finished: .*|interrupted by \S+); the work is on \S+; resume: (.*)$/;
const RUN_ID_LINE = /^\[[^\]]+\] harness run (\S+):/m;
const CLOSED_LINE = /^\[[^\]]+\] rows closed: (\d+)$/gm;
// What may come back to the command line from a run's output: a branch name or a row id, nothing that reads as a flag.
const SAFE = /^(?!-)[\w@%+=:,./-]+$/;

export type RunResult = { code: number | null; output: string };
export type WatchDeps = {
  spawnRun: (args: string[], env: Record<string, string>) => Promise<RunResult>;
  gate: (profile: string | null, nTasks: number) => Promise<GateResult>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  log: (text: string) => void;
};

const valOf = (args: string[], name: string) => (args.includes(name) && args.indexOf(name) + 1 < args.length ? args[args.indexOf(name) + 1] : "");
const PROFILES = ["auto", "engine", "mechanical", "docs", "fix"];
/** The rows and the profile the run's own gate counts: --profile, else --config's "profile", as src/run.ts reads them. */
export function sizeOf(args: string[]): { profile: string | null; nTasks: number } {
  const n = Number(valOf(args, "--tasks") || "1");
  let profile: string | null = valOf(args, "--profile") || null;
  if (profile === null && valOf(args, "--config")) {
    try {
      const c = JSON.parse(readFileSync(resolve(valOf(args, "--config")), "utf8"));
      if (typeof c?.profile === "string" && PROFILES.includes(c.profile)) profile = c.profile;
    } catch {} // the run itself stops on a --config it cannot read
  }
  return { profile, nTasks: valOf(args, "--task") ? 1 : Number.isInteger(n) && n >= 1 ? n : 1 };
}

/**
 * One argument of a printed command, quoted for the shell it will be pasted into: bash, or PowerShell on Windows,
 * where a backslash escapes nothing and "$x" expands (SoT PS5). unquote() reads both back.
 */
export function quoteArg(a: string, platform: string = process.platform): string {
  if (platform === "win32") return /^[\w+=:./\\-]+$/.test(a) ? a : `'${a.replace(/'/g, "''")}'`;
  return /^[\w@%+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/(["\\$`])/g, "\\$1")}"`;
}
const unquote = (a: string) =>
  a.length > 1 && a.startsWith("'") && a.endsWith("'") ? a.slice(1, -1).replace(/''/g, "'") : a.startsWith('"') && a.endsWith('"') ? a.slice(1, -1).replace(/\\(["\\$`])/g, "$1") : a;
/** The branch and row on the last resume line of a run's output, or null. */
export function resumeOf(output: string): { branch: string; task: string | null } | null {
  const line = output.split(/\r?\n/).reverse().find((l) => END_LINE.test(l));
  const cmd = line ? END_LINE.exec(line)![1] : "";
  const arg = `("(?:[^"\\\\]|\\\\.)*"|'(?:[^']|'')*'|\\S+)`;
  const m = new RegExp(`\\s--branch\\s+${arg}(?:\\s+--task\\s+${arg})?\\s*$`).exec(cmd);
  if (!m) return null;
  const branch = unquote(m[1]);
  const task = m[2] ? unquote(m[2]) : null;
  if (!SAFE.test(branch) || (task !== null && !SAFE.test(task))) return null;
  return { branch, task };
}

/** The arguments with --branch, --task and --tasks replaced, as src/run.ts builds its resume command. */
export function resumeArgs(args: string[], r: { branch: string; task: string | null }): string[] {
  const drop = ["--branch", "--task", "--tasks"];
  const kept = args.filter((a, i) => !drop.includes(a) && !drop.includes(args[i - 1]));
  return [...kept, "--branch", r.branch, ...(r.task ? ["--task", r.task] : [])];
}

/** The rows a run closed, from its last "rows closed:" line; 0 when it printed none. */
export function closedOf(output: string): number {
  const all = [...output.replace(/\r/g, "").matchAll(CLOSED_LINE)];
  return all.length ? Number(all.at(-1)![1]) : 0;
}

export type Ending = "done" | "stop" | "failed" | "limit" | "cap" | "interrupted" | "gate";
export function endingOf(r: RunResult): Ending {
  if (r.code === 0) return "done";
  if (r.code === 2) return "stop";
  if (r.code === 1) return LIMIT_LINE.test(r.output) ? "limit" : "failed";
  if (r.code === 4) return "cap";
  if (r.code === 130) return "interrupted";
  if (r.code === 3) return "gate";
  return "failed";
}

export async function watch(runArgs: string[], opts: { maxRestarts?: number; dryRun?: boolean }, deps: WatchDeps): Promise<number> {
  const maxRestarts = opts.maxRestarts ?? 3;
  const { profile, nTasks } = sizeOf(runArgs);
  const { gate, now, sleep, log } = deps;

  // Wait until the gate says ok. Unknown starts at once, unless `unknownUntil` (after a limit with no reset time)
  // says to keep polling until then.
  const waitForWindow = async (unknownUntil: number) => {
    for (;;) {
      const g = await gate(profile, nTasks);
      log(g.text);
      if (g.verdict === "ok") return;
      if (g.verdict === "unknown" && now() >= unknownUntil) return log("no usage reading: starting anyway");
      const reset = g.resetsAt ? Date.parse(g.resetsAt) : NaN;
      const ms = g.verdict === "wait" && Number.isFinite(reset) && reset + AFTER_RESET_MS > now() ? reset + AFTER_RESET_MS - now() : POLL_MS;
      log(`waiting ${Math.ceil(ms / 60000)} min`);
      await sleep(ms);
    }
  };

  if (opts.dryRun) {
    const g = await gate(profile, nTasks);
    log(g.text);
    log(`would start: node ${RUN_TS} ${runArgs.join(" ")}`);
    return 0;
  }

  let args = runArgs;
  let env: Record<string, string> = {};
  let resumed = false; // this start came from a resume line: one row, not the rest of a --tasks run
  let closed = 0; // rows closed by every run so far
  // A --tasks n run cut on a row is resumed on that row alone; the rows after it are started again once it is done.
  const wanted = valOf(runArgs, "--task") ? 0 : nTasks;
  await waitForWindow(now());
  for (let restarts = 0; ; restarts++) {
    log(`starting: node src/run.ts ${args.join(" ")}`);
    const r = await deps.spawnRun(args, env);
    const ending = endingOf(r);
    closed += closedOf(r.output);
    log(`run ended: exit ${r.code} (${ending})`);
    const left = wanted - closed;
    if (ending === "done" && !(resumed && left > 0)) return 0;
    if (ending === "stop" || ending === "failed") return log("not restarted: the run failed or was given bad arguments"), 1;
    if (restarts >= maxRestarts) return log(`not restarted: ${maxRestarts} restart(s) made, --max-restarts reached`), 1;
    const id = RUN_ID_LINE.exec(r.output)?.[1];
    env = id && SAFE.test(id) ? { HARNESS_RESUMED_FROM: id } : {};
    if (ending === "done") {
      // The resumed row is done; the first arguments again, for the rows the first run did not reach.
      log(`the resumed row is done, ${closed} of ${wanted} row(s) closed: starting the first arguments again with --tasks ${left}`);
      const drop = ["--tasks"];
      args = [...runArgs.filter((a, i) => !drop.includes(a) && !drop.includes(runArgs[i - 1])), "--tasks", String(left)];
      resumed = false;
      await waitForWindow(now());
      continue;
    }
    const at = resumeOf(r.output);
    if (at) (args = resumeArgs(args, at)), (resumed = true);
    else log("the run printed no resume line (nothing was pushed): starting the same arguments again");
    if (ending === "limit") {
      const limitAt = now();
      const g = await gate(profile, nTasks);
      const reset = g.resetsAt ? Date.parse(g.resetsAt) : NaN;
      // A 429 is not always a spent window: when the gate says there is room, no sleep to the reset.
      if (g.verdict !== "ok" && Number.isFinite(reset) && reset + AFTER_RESET_MS > now()) {
        log(`usage limit: waiting until ${new Date(reset + AFTER_RESET_MS).toLocaleString()}`);
        await sleep(reset + AFTER_RESET_MS - now());
        await waitForWindow(now());
      } else await waitForWindow(limitAt + WINDOW_MS);
    } else await waitForWindow(now());
  }
}

// ---------- CLI ----------
let running: ChildProcess | null = null; // the run under way, which a signal to the watchdog must reach
function spawnRun(args: string[], env: Record<string, string>): Promise<RunResult> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [RUN_TS, ...args], { stdio: ["inherit", "pipe", "pipe"], env: { ...process.env, ...env } });
    running = child;
    let output = "";
    const keep = (chunk: Buffer, to: NodeJS.WriteStream) => {
      to.write(chunk);
      output = (output + chunk.toString("utf8")).slice(-256 * 1024);
    };
    child.stdout.on("data", (c) => keep(c, process.stdout));
    child.stderr.on("data", (c) => keep(c, process.stderr));
    child.on("error", (e) => done({ code: null, output: output + String(e) }));
    child.on("close", (code) => ((running = null), done({ code, output })));
  });
}

/** One watchdog per runs folder: the lock holds the pid; a pid that is gone leaves a lock that is taken over. */
export function takeLock(path: string, pid = process.pid): string | null {
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(path, String(pid), { flag: "wx" });
      return null;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") return (e as Error).message;
      const held = Number(readFileSync(path, "utf8").trim());
      let alive = false;
      try {
        alive = Number.isInteger(held) && held > 0 && (process.kill(held, 0), true);
      } catch (k) {
        alive = (k as NodeJS.ErrnoException).code === "EPERM";
      }
      if (alive) return `another watchdog (pid ${held}) holds ${path}`;
      unlinkSync(path);
    }
  }
  return `could not take ${path}`;
}

async function main(argv: string[]): Promise<number> {
  const sep = argv.indexOf("--");
  if (sep < 0 || sep === argv.length - 1) {
    console.error("usage: node src/watch.ts [--max-restarts 3] [--dry-run] -- <src/run.ts arguments>");
    return 2;
  }
  const own = argv.slice(0, sep);
  const runArgs = argv.slice(sep + 1);
  const max = own.includes("--max-restarts") ? Number(own[own.indexOf("--max-restarts") + 1]) : 3;
  if (!Number.isInteger(max) || max < 0) {
    console.error(`--max-restarts takes a whole number from 0, got "${own[own.indexOf("--max-restarts") + 1] ?? ""}"`);
    return 2;
  }
  const runsDir = resolve(valOf(runArgs, "--runs") || DEFAULT_RUNS);
  const log = (text: string) => console.log(`[watch ${new Date().toISOString().slice(0, 19).replace("T", " ")}Z] ${text}`);
  const deps: WatchDeps = { spawnRun, gate: (p, n) => canStart(p, n, { runsDir }), now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), log };
  if (own.includes("--dry-run")) return watch(runArgs, { maxRestarts: max, dryRun: true }, deps);
  mkdirSync(runsDir, { recursive: true });
  const lock = join(runsDir, "watch.lock");
  const held = takeLock(lock);
  if (held) {
    console.error(held);
    return 2;
  }
  const free = () => {
    try {
      if (readFileSync(lock, "utf8").trim() === String(process.pid)) unlinkSync(lock);
    } catch {}
  };
  process.on("exit", free);
  // A signal stops the run first and the watchdog after it, with no restart: the run stops its sandbox, closes its
  // ledger and prints its resume line, and the lock is held until then. A second signal does not wait for that.
  // On Windows kill() would end the run before it could do any of it, and Ctrl-C reaches the run by itself.
  let isStopping = false;
  // Ctrl-C on "watch | tee log" ends tee too: a line that cannot be shown must not end the wait for the run.
  for (const to of [process.stdout, process.stderr]) to.on("error", () => {});
  for (const sig of ["SIGINT", "SIGTERM"] as const)
    process.on(sig, () => {
      if (!running || isStopping) process.exit(130);
      isStopping = true;
      running.on("close", () => process.exit(130));
      if (process.platform !== "win32") running.kill(sig);
    });
  return watch(runArgs, { maxRestarts: max }, deps);
}

// process.exitCode, not process.exit(): exiting right after the gate's fetch crashes Node on Windows (see exitAfterFetch).
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
