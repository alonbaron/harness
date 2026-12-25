// src/usage.ts with no network and no credentials: the probe gets a stub fetch and a stub token, the gate a stub probe.
//   node --test test/usage.test.ts

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { appendSession, canStart, COLUMNS, decide, estimate, main, probe, readSessions, sessionsPath, usageLine, weeklyMax, type Session, type Usage } from "../src/usage.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "usage-test-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const runsDir = () => mkdtempSync(join(tmp, `runs${++n}-`));

const TOKEN = "sk-ant-oat01-SECRET-TOKEN-xyz";
const answer = (status: number, body: unknown = {}) => ({ status, json: async () => body });
const BODY = { five_hour: { utilization: 40, utilization_precise: 41.5, resets_at: "2026-12-14T18:00:00Z" }, seven_day: { utilization: 12, resets_at: "2026-12-20T00:00:00Z" } };

test("probe reads both windows, prefers utilization_precise, and sends the token only in the header", async () => {
  const seen: Array<Record<string, string>> = [];
  const u = await probe({ stub: "", readToken: () => TOKEN, fetch: async (url, init) => (seen.push(init.headers), answer(200, BODY)) });
  assert.deepEqual(u, { source: "api", fiveHour: 41.5, resetsAt: "2026-12-14T18:00:00Z", sevenDay: 12, sevenDayResetsAt: "2026-12-20T00:00:00Z" });
  assert.equal(seen[0].Authorization, `Bearer ${TOKEN}`);
  assert.equal(seen[0]["anthropic-beta"], "oauth-2025-04-20");
  // utilization alone, when there is no precise value
  const plain = await probe({ stub: "", readToken: () => TOKEN, fetch: async () => answer(200, { five_hour: { utilization: 7, resets_at: "x" } }) });
  assert.equal(plain.fiveHour, 7);
  assert.equal(plain.sevenDay, undefined);
  const line = usageLine(u);
  assert.match(line, /^window 41\.5%, resets .+, weekly 12%, source api$/);
  assert.ok(!JSON.stringify(u).includes(TOKEN) && !line.includes(TOKEN));
});

test("the token never shows: not in a failure's reason, not in the CLI's output", async () => {
  const thrown = await probe({ stub: "", readToken: () => TOKEN, fetch: async () => { throw new Error(`connect failed for Bearer ${TOKEN}`); } });
  assert.equal(thrown.source, "unavailable");
  assert.ok(!thrown.reason!.includes(TOKEN), thrown.reason);
  for (const status of [403, 500]) {
    const u = await probe({ stub: "", readToken: () => TOKEN, fetch: async () => answer(status) });
    assert.deepEqual(u, { source: "unavailable", reason: `HTTP ${status}` });
  }
  // The CLI, with a stub reading: every byte it prints is free of the token.
  const r = spawnSync(process.execPath, [join(ROOT, "src", "usage.ts"), "probe"], { encoding: "utf8", env: { ...process.env, HARNESS_USAGE_STUB: JSON.stringify({ source: "api", fiveHour: 10 }) } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^window 10%, resets unknown, weekly unknown, source api\n$/);
});

test("a 401 refreshes the token once with claude and tries again with the new one", async () => {
  let token = "old";
  let refreshed = 0;
  const sent: string[] = [];
  const u = await probe({
    stub: "",
    readToken: () => token,
    refresh: () => { refreshed++; token = "new"; },
    fetch: async (_u, init) => (sent.push(init.headers.Authorization), init.headers.Authorization === "Bearer new" ? answer(200, BODY) : answer(401)),
  });
  assert.equal(refreshed, 1);
  assert.deepEqual(sent, ["Bearer old", "Bearer new"]);
  assert.equal(u.source, "api");
  // Still a 401 after the refresh: unavailable, no third try.
  sent.length = 0;
  const again = await probe({ stub: "", readToken: () => "t", refresh: () => {}, fetch: async (_u, init) => (sent.push(init.headers.Authorization), answer(401)) });
  assert.equal(again.source, "unavailable");
  assert.equal(sent.length, 2);
});

test("no credentials or no five_hour: unavailable, and the gate says unknown with the estimate it would use", async () => {
  assert.equal((await probe({ stub: "", readToken: () => null, fetch: async () => assert.fail("no request without a token") })).source, "unavailable");
  assert.equal((await probe({ stub: "", readToken: () => TOKEN, fetch: async () => answer(200, { seven_day: {} }) })).source, "unavailable");
  const g = await canStart("mechanical", 1, { runsDir: runsDir(), probe: async () => ({ source: "unavailable", reason: "no OAuth token" }) });
  assert.equal(g.verdict, "unknown");
  assert.equal(g.estimate, 5);
  assert.match(g.text, /^gate unknown: no usage reading \(no OAuth token\); 1 row\(s\) of mechanical: estimate 5%/);
});

test("the gate's boundary: 95 + 5 starts, 96 + 5 waits", async () => {
  assert.equal(decide(95, 5), "ok");
  assert.equal(decide(96, 5), "wait");
  assert.equal(decide(null, 5), "unknown");
  const at = (fiveHour: number) => canStart("mechanical", 1, { runsDir: runsDir(), probe: async () => ({ source: "api", fiveHour, resetsAt: "2026-12-14T18:00:00Z" }) });
  assert.equal((await at(95)).verdict, "ok");
  const w = await at(96);
  assert.equal(w.verdict, "wait");
  assert.equal(w.resetsAt, "2026-12-14T18:00:00Z");
  // The CLI's exit codes: 0 ok, 3 wait, 4 unknown.
  const cli = (u: Usage) => spawnSync(process.execPath, [join(ROOT, "src", "usage.ts"), "gate", "--profile", "mechanical", "--runs", runsDir()], { encoding: "utf8", env: { ...process.env, HARNESS_USAGE_STUB: JSON.stringify(u) } }).status;
  assert.equal(cli({ source: "api", fiveHour: 95 }), 0);
  assert.equal(cli({ source: "api", fiveHour: 96 }), 3);
  assert.equal(cli({ source: "unavailable" }), 4);
});

test("the weekly window: at or above the threshold the gate waits for the weekly reset; below it, or with no 7-day reading, the 5-hour rule decides", async () => {
  const WEEK = "2026-12-20T00:00:00Z";
  const at = (sevenDay: number | undefined, weeklyMax?: number, fiveHour = 10) =>
    canStart("mechanical", 1, { runsDir: runsDir(), weeklyMax, probe: async () => ({ source: "api", fiveHour, resetsAt: "2026-12-14T18:00:00Z", sevenDay, sevenDayResetsAt: WEEK }) });
  const w = await at(98);
  assert.equal(w.verdict, "wait");
  assert.equal(w.resetsAt, WEEK, "the watchdog waits for the weekly reset, not the 5-hour one");
  assert.match(w.text, /^gate wait: weekly window 98% >= 98% \(HARNESS_WEEKLY_MAX\)/);
  assert.match(w.text, /weekly resets /);
  assert.equal((await at(97.9)).verdict, "ok");
  assert.equal((await at(undefined)).verdict, "ok", "no 7-day reading: the weekly check is skipped");
  // A full 5-hour window and a full week: the weekly reset is the one to wait for.
  assert.equal((await at(99, undefined, 99)).resetsAt, WEEK);
  // The threshold is configurable.
  assert.equal((await at(90, 90)).verdict, "wait");
  assert.equal((await at(89, 90)).verdict, "ok");
  assert.equal(weeklyMax(undefined), 98);
  assert.equal(weeklyMax("95"), 95);
  for (const bad of ["", "x", "-1", "101"]) assert.equal(weeklyMax(bad), 98, `HARNESS_WEEKLY_MAX=${JSON.stringify(bad)} falls back to 98`);
  // No 5-hour reading stays unknown, whatever the week reads.
  const u = await canStart("mechanical", 1, { runsDir: runsDir(), probe: async () => ({ source: "unavailable", sevenDay: 100 }) });
  assert.equal(u.verdict, "unknown");
  // The CLI: exit 3 on a spent week, and HARNESS_WEEKLY_MAX reaches it.
  const cli = (sevenDay: number, max?: string) =>
    spawnSync(process.execPath, [join(ROOT, "src", "usage.ts"), "gate", "--profile", "mechanical", "--runs", runsDir()], {
      encoding: "utf8",
      env: { ...process.env, HARNESS_WEEKLY_MAX: max ?? "", HARNESS_USAGE_STUB: JSON.stringify({ source: "api", fiveHour: 10, sevenDay, sevenDayResetsAt: WEEK }) },
    }).status;
  assert.equal(cli(98), 3);
  assert.equal(cli(97), 0);
  assert.equal(cli(97, "96"), 3);
});

test("estimates: the priors, auto as engine, one batch review for a light batch", () => {
  assert.equal(estimate("mechanical", 1).estimate, 5);
  assert.equal(estimate("docs", 1).estimate, 2);
  assert.equal(estimate("engine", 2).estimate, 50);
  assert.equal(estimate(null, 1).estimate, 25);
  assert.equal(estimate("mechanical", 3).estimate, 3 * 5 + 29);
  assert.equal(estimate("engine", 3).batch, 0);
});

test("the logged median replaces the prior once a done run of that profile has both readings", () => {
  const row = (o: Partial<Session>): Session => Object.fromEntries(COLUMNS.map((c) => [c, o[c] ?? ""])) as Session;
  const sessions = [
    row({ profile: "mechanical", outcome: "done", window_delta: "4", tasks: "1.1" }),
    row({ profile: "mechanical", outcome: "done", window_delta: "12", tasks: "1.2,1.3" }), // 6 per row
    row({ profile: "mechanical", outcome: "done", window_delta: "9", tasks: "1.4" }),
    row({ profile: "mechanical", outcome: "limit", window_delta: "60", tasks: "1.5" }), // a cut run is not a cost
    row({ profile: "mechanical", outcome: "done", window_delta: "", tasks: "1.6" }), // no reading
    row({ profile: "engine", outcome: "done", window_delta: "20", tasks: "2.1" }),
  ];
  const e = estimate("mechanical", 1, sessions);
  assert.equal(e.perTask, 6);
  assert.match(e.basis, /median of 3 logged run/);
  assert.equal(estimate("engine", 1, sessions).estimate, 20);
  assert.equal(estimate("docs", 1, sessions).estimate, 2, "no docs run logged: the prior");
});

test("the session log: a header once, rows appended, tabs and line breaks flattened; log and stats print them", async () => {
  const dir = runsDir();
  const path = sessionsPath(dir);
  appendSession(path, { start: "2026-12-14T10:00:00Z", run_id: "r1", profile: "mechanical", tasks: "1.2", window_before: "40", window_after: "45", window_delta: "5", cost_usd: "1.20", outcome: "done" });
  appendSession(path, { run_id: "r2", profile: "mechanical", tasks: "a\tb\nc", outcome: "limit" });
  const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
  assert.equal(lines.length, 3);
  assert.equal(lines[0], COLUMNS.join("\t"));
  assert.equal(lines.filter((l) => l.startsWith("start\t")).length, 1);
  const s = readSessions(path);
  assert.equal(s[1].tasks, "a b c");
  assert.equal(s[0].window_delta, "5");
  const out: string[] = [];
  assert.equal(await main(["log", "--runs", dir], (x) => out.push(x)), 0);
  assert.match(out[0], /run_id/);
  assert.match(out[0], /r2/);
  out.length = 0;
  assert.equal(await main(["stats", "--runs", dir], (x) => out.push(x)), 0);
  assert.match(out[0], /mechanical\s+2\s+1\s+5\.0\s+1\.20\s+5/);
});
