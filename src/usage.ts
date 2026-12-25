#!/usr/bin/env node
// usage: the 5-hour usage window, read before a run, and the log of what each run cost of it.
//
//   node src/usage.ts probe                                  one line: window %, resets at, weekly %, source
//   node src/usage.ts gate [--profile p] [--tasks n] [--runs <dir>]
//                                                            may a run of n rows of profile p start now?
//                                                            exit 0 ok, 3 wait, 4 unknown (no usage reading)
//   node src/usage.ts log [--runs <dir>]                     the session log, as a table
//   node src/usage.ts stats [--runs <dir>]                   median window delta and cost per profile
//
// The reading: GET https://api.anthropic.com/api/oauth/usage with the OAuth token Claude Code keeps in
// ~/.claude/.credentials.json (claudeAiOauth.accessToken) and anthropic-beta: oauth-2025-04-20. On a 401 one short
// `claude -p --model haiku --strict-mcp-config ok` refreshes the token, and the request is tried once more. The token
// is never printed, logged or written. No credentials, or any failure: the source is "unavailable", and the gate
// reports unknown with the estimate it would have used. utilization is read as a percent, 0 to 100 (SoT PD5).
//
// The rule (SoT PD2): a run may take the window to 100%, and starts only if current% + estimate <= 100. The estimate
// per row is the prior of its profile (mechanical 5, fix 5, docs 2, engine 25; auto and no profile count as engine),
// or, once a run of that profile is logged as done with both readings, the median of the logged per-row deltas. A
// light profile (mechanical, fix, docs) with more than one row adds one batch review (29: one measurement, 2026-12-14,
// the batch review of six PRs in another project). The weekly window (SoT PD7):
// at or above HARNESS_WEEKLY_MAX (default 98) the gate says wait, with the weekly resets_at; no 7-day reading skips it.
//
// The session log is <runs>/sessions.tsv, one row per src/run.ts run, written by src/run.ts.
//
// HARNESS_USAGE_STUB, a JSON reading such as {"source":"api","fiveHour":40,"resetsAt":"..."}, replaces the network:
// the tests use it so no test reads credentials or calls out.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RUNS = join(HERE, "..", "runs");
export const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
export const PRIORS: Record<string, number> = { mechanical: 5, fix: 5, docs: 2, engine: 25, batchReview: 29 };
export const LIGHT = new Set(["mechanical", "fix", "docs"]);

export type Usage = {
  source: "api" | "unavailable";
  fiveHour?: number;
  resetsAt?: string;
  sevenDay?: number;
  sevenDayResetsAt?: string;
  reason?: string;
};

export type ProbeDeps = {
  fetch?: (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json: () => Promise<unknown> }>;
  readToken?: () => string | null;
  refresh?: () => void;
  stub?: string;
};

function readToken(): string | null {
  try {
    const creds = JSON.parse(readFileSync(join(homedir(), ".claude", ".credentials.json"), "utf8"));
    const t = creds?.claudeAiOauth?.accessToken;
    return typeof t === "string" && t ? t : null;
  } catch {
    return null;
  }
}

// The command is fixed, so a shell (which Windows needs to find claude.cmd) gets nothing from outside.
function refresh(): void {
  spawnSync("claude", ["-p", "--model", "haiku", "--strict-mcp-config", "ok"], { stdio: "ignore", timeout: 120000, shell: process.platform === "win32" });
}

const pct = (w: any): number | undefined => {
  const v = w?.utilization_precise ?? w?.utilization;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
};
const when = (w: any): string | undefined => (typeof w?.resets_at === "string" && w.resets_at ? w.resets_at : undefined);

/** Reads the usage window. Never throws, and never puts the token in what it returns. */
export async function probe(deps: ProbeDeps = {}): Promise<Usage> {
  const stub = deps.stub ?? process.env.HARNESS_USAGE_STUB;
  if (stub) {
    try {
      return JSON.parse(stub) as Usage;
    } catch {
      return { source: "unavailable", reason: "HARNESS_USAGE_STUB is not JSON" };
    }
  }
  const get = deps.fetch ?? ((url, init) => fetch(url, init));
  const token = (deps.readToken ?? readToken)();
  if (!token) return { source: "unavailable", reason: "no OAuth token in ~/.claude/.credentials.json" };
  const ask = (t: string) => get(USAGE_URL, { headers: { Authorization: `Bearer ${t}`, "anthropic-beta": "oauth-2025-04-20" } });
  try {
    let r = await ask(token);
    if (r.status === 401) {
      (deps.refresh ?? refresh)();
      const fresh = (deps.readToken ?? readToken)();
      if (!fresh) return { source: "unavailable", reason: "401, and no token after the refresh" };
      r = await ask(fresh);
    }
    if (r.status !== 200) return { source: "unavailable", reason: `HTTP ${r.status}` };
    const body = (await r.json()) as any;
    const fiveHour = pct(body?.five_hour);
    if (fiveHour === undefined) return { source: "unavailable", reason: "no five_hour utilization in the answer" };
    return { source: "api", fiveHour, resetsAt: when(body.five_hour), sevenDay: pct(body?.seven_day), sevenDayResetsAt: when(body?.seven_day) };
  } catch (e) {
    // A network error's message names the host, not the request's headers; the token is cut out all the same.
    const msg = String((e as Error)?.message ?? e).split(token).join("<token>");
    return { source: "unavailable", reason: msg.slice(0, 200) };
  }
}

const local = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString() : "unknown";
};
const fmt = (n?: number) => (n === undefined ? "unknown" : `${Math.round(n * 10) / 10}%`);
export function usageLine(u: Usage): string {
  if (u.source !== "api") return `window unknown, resets unknown, weekly unknown, source unavailable${u.reason ? ` (${u.reason})` : ""}`;
  return `window ${fmt(u.fiveHour)}, resets ${local(u.resetsAt)}, weekly ${fmt(u.sevenDay)}, source api`;
}

/**
 * Ends the process with `code` after a fetch. On Windows (Node 24), process.exit() soon after a fetch crashes Node
 * with 0xC0000409 (libuv: "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)"), and the shell reads that
 * crash, not the code. Measured 2026-12-14: an exit at once crashed 6 times of 6, an exit 50 ms later 0 of 3.
 * So the code is set first, the event loop gets 300 ms to close what the fetch left, and then the process exits.
 * Where nothing else runs, setting process.exitCode and returning is enough (the CLIs below do that).
 */
export async function exitAfterFetch(code: number): Promise<never> {
  process.exitCode = code;
  await new Promise((r) => setTimeout(r, 300));
  process.exit(code);
}

// ---------- the session log ----------
export const COLUMNS = ["start", "end", "run_id", "repo", "tasks", "profile", "build", "window_before", "window_after", "window_delta", "cost_usd", "minutes", "outcome", "resumed_from"] as const;
export type Session = Record<(typeof COLUMNS)[number], string>;
export const sessionsPath = (runsDir = DEFAULT_RUNS) => join(resolve(runsDir), "sessions.tsv");

export function appendSession(path: string, row: Partial<Session>): void {
  const clean = (v: unknown) => (v === undefined || v === null ? "" : String(v).replace(/[\t\r\n]+/g, " "));
  if (!existsSync(path)) appendFileSync(path, COLUMNS.join("\t") + "\n", "utf8");
  appendFileSync(path, COLUMNS.map((c) => clean(row[c])).join("\t") + "\n", "utf8");
}

export function readSessions(path: string): Session[] {
  if (!existsSync(path)) return [];
  const [head, ...lines] = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  const cols = head.split("\t");
  return lines.map((l) => {
    const v = l.split("\t");
    return Object.fromEntries(COLUMNS.map((c) => [c, v[cols.indexOf(c)] ?? ""])) as Session;
  });
}

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const taskCount = (s: string) => Math.max(1, s.split(",").filter((t) => t.trim()).length);

/** Per-row deltas of the runs of this profile that ended done with both readings (SoT PD6). */
export function loggedDeltas(sessions: Session[], profile: string): number[] {
  return sessions.filter((s) => (s.profile || "auto") === profile && s.outcome === "done" && Number.isFinite(num(s.window_delta))).map((s) => num(s.window_delta) / taskCount(s.tasks));
}

export function estimate(profile: string | null, nTasks: number, sessions: Session[] = []) {
  const p = profile ?? "auto";
  const logged = median(loggedDeltas(sessions, p));
  const perTask = logged ?? PRIORS[p] ?? PRIORS.engine;
  const batch = LIGHT.has(p) && nTasks > 1 ? PRIORS.batchReview : 0;
  return { estimate: perTask * nTasks + batch, perTask, batch, basis: logged === null ? "prior" : `median of ${loggedDeltas(sessions, p).length} logged run(s)` };
}

export type Verdict = "ok" | "wait" | "unknown";
export type GateResult = { verdict: Verdict; current: number | null; estimate: number; resetsAt?: string; usage: Usage; text: string };

/** The rule alone: ok iff current + estimate <= 100. */
export function decide(current: number | null, est: number): Verdict {
  if (current === null) return "unknown";
  return current + est <= 100 + 1e-9 ? "ok" : "wait";
}

export const WEEKLY_MAX = 98;
/** The weekly threshold (SoT PD7): HARNESS_WEEKLY_MAX when it is a number from 0 to 100, else 98. */
export function weeklyMax(env: string | undefined = process.env.HARNESS_WEEKLY_MAX): number {
  const n = env === undefined || env.trim() === "" ? NaN : Number(env);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : WEEKLY_MAX;
}

export async function canStart(profile: string | null, nTasks: number, opts: { runsDir?: string; probe?: () => Promise<Usage>; weeklyMax?: number } = {}): Promise<GateResult> {
  const usage = await (opts.probe ?? (() => probe()))();
  const e = estimate(profile, nTasks, readSessions(sessionsPath(opts.runsDir)));
  const current = usage.source === "api" && usage.fiveHour !== undefined ? usage.fiveHour : null;
  const what = `${nTasks} row(s) of ${profile ?? "auto"}: estimate ${Math.round(e.estimate * 10) / 10}% (${e.basis}${e.batch ? `, + ${e.batch} batch review` : ""})`;
  // A spent weekly window outlasts any 5-hour reset, so it is checked first and its reset is the one to wait for (SoT PD7).
  const wMax = opts.weeklyMax ?? weeklyMax();
  if (current !== null && typeof usage.sevenDay === "number" && usage.sevenDay >= wMax - 1e-9)
    return { verdict: "wait", current, estimate: e.estimate, resetsAt: usage.sevenDayResetsAt, usage, text: `gate wait: weekly window ${fmt(usage.sevenDay)} >= ${wMax}% (HARNESS_WEEKLY_MAX); ${what}; weekly resets ${local(usage.sevenDayResetsAt)}` };
  const verdict = decide(current, e.estimate);
  const text =
    verdict === "unknown"
      ? `gate unknown: no usage reading (${usage.reason ?? "unavailable"}); ${what}`
      : `gate ${verdict}: window ${fmt(current!)} + ${what} ${verdict === "ok" ? "<=" : ">"} 100%; resets ${local(usage.resetsAt)}`;
  return { verdict, current, estimate: e.estimate, resetsAt: usage.resetsAt, usage, text };
}

// ---------- CLI ----------
function table(rows: string[][]): string {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length)));
  return rows.map((r) => r.map((c, i) => (c ?? "").padEnd(w[i])).join("  ").trimEnd()).join("\n");
}

export function stats(sessions: Session[]): string[][] {
  const profiles = [...new Set(sessions.map((s) => s.profile || "auto"))].sort();
  return [["profile", "runs", "done", "median delta/row %", "median cost/run $", "estimate/row %"]].concat(
    profiles.map((p) => {
      const of = sessions.filter((s) => (s.profile || "auto") === p);
      const d = median(loggedDeltas(sessions, p));
      const c = median(of.map((s) => num(s.cost_usd)).filter(Number.isFinite));
      return [p, String(of.length), String(of.filter((s) => s.outcome === "done").length), d === null ? "-" : d.toFixed(1), c === null ? "-" : c.toFixed(2), String(estimate(p, 1, sessions).perTask)];
    }),
  );
}

export async function main(argv: string[], out: (s: string) => void = console.log): Promise<number> {
  const val = (name: string, dflt = "") => (argv.includes(name) && argv.indexOf(name) + 1 < argv.length ? argv[argv.indexOf(name) + 1] : dflt);
  const runsDir = val("--runs", DEFAULT_RUNS);
  switch (argv[0]) {
    case "probe":
      out(usageLine(await probe()));
      return 0;
    case "gate": {
      const n = Number(val("--tasks", "1"));
      if (!Number.isInteger(n) || n < 1) {
        out(`--tasks takes a whole number above 0, got "${val("--tasks")}"`);
        return 2;
      }
      const g = await canStart(val("--profile") || null, n, { runsDir });
      out(g.text);
      return g.verdict === "ok" ? 0 : g.verdict === "wait" ? 3 : 4;
    }
    case "log": {
      const s = readSessions(sessionsPath(runsDir));
      out(s.length ? table([[...COLUMNS], ...s.map((r) => COLUMNS.map((c) => r[c]))]) : `no sessions logged in ${sessionsPath(runsDir)}`);
      return 0;
    }
    case "stats": {
      const s = readSessions(sessionsPath(runsDir));
      out(s.length ? table(stats(s)) : `no sessions logged in ${sessionsPath(runsDir)}`);
      return 0;
    }
    default:
      out("usage: node src/usage.ts <probe|gate|log|stats> [--profile p] [--tasks n] [--runs dir]");
      return 2;
  }
}

// process.exitCode, not process.exit(): on Windows, exiting while fetch's keep-alive socket is still closing
// crashes Node (0xC0000409, a libuv assertion), and the shell reads that crash instead of the code.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
