#!/usr/bin/env node
// Runs inside the sandbox, once per stage. The orchestrator on the host starts it with `sbx exec -i` and writes one
// JSON document to its stdin:
//   { label, cwd, args, prompt, env, timeoutMs, command }     (label names the stage; this runner does not use it)
// It starts `claude` with exactly those args in cwd (no shell, so nothing is quoted), hands it the prompt on stdin,
// and passes claude's stdout, stderr and exit code back. `command` replaces ["claude"]: in tests, and for a
// --verify command of the gate (src/run.ts), which is run through here for the time limit and the process group.
//
// The child leads its own process group. Past timeoutMs the whole group is signalled (SIGTERM, then SIGKILL 5 s
// later if claude is still there) and the runner exits 124. Whenever claude exits, stopped or finished, the group
// gets a SIGKILL before the runner exits, so a test runner, a shell or a background server the stage left behind
// does not outlive it, even one that ignores SIGTERM.

import { spawn } from "node:child_process";

let text = "";
process.stdin.setEncoding("utf8"); // one UTF-8 stream: a character cut in two by a chunk boundary is put back together
for await (const chunk of process.stdin) text += chunk;
let doc;
try {
  doc = JSON.parse(text);
} catch (e) {
  console.error(`run-stage: stdin is not a JSON document (${e.message})`);
  process.exit(2);
}
const [bin, ...lead] = Array.isArray(doc.command) && doc.command.length ? doc.command : ["claude"];
const isWindows = process.platform === "win32"; // tests only; the sandbox is Linux
const child = spawn(bin, [...lead, ...(doc.args ?? [])], {
  cwd: doc.cwd || process.cwd(),
  env: { ...process.env, ...(doc.env ?? {}) },
  stdio: ["pipe", "inherit", "inherit"],
  detached: !isWindows,
});
const signal = (sig) => {
  try {
    if (isWindows) child.kill(sig);
    else process.kill(-child.pid, sig);
  } catch {}
};
let isTimedOut = false;
const clock =
  typeof doc.timeoutMs === "number" && doc.timeoutMs > 0
    ? setTimeout(() => {
        isTimedOut = true;
        signal("SIGTERM");
        setTimeout(() => signal("SIGKILL"), 5000).unref();
      }, doc.timeoutMs)
    : null;
// The host stopping this runner (sbx exec ended) takes claude with it.
for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, () => signal("SIGTERM"));
child.on("error", (e) => {
  console.error(`run-stage: could not start ${bin} (${e.message})`);
  process.exit(127);
});
child.on("exit", (code, sig) => {
  clearTimeout(clock);
  // claude itself is gone, stopped or finished. Whatever it left in its process group goes now: a process that
  // ignored the SIGTERM above, a server a stage started in the background. Once this runner exits, nothing else
  // signals that group, and the SIGKILL timer above dies with the runner.
  signal("SIGKILL");
  if (isTimedOut) {
    console.error(`run-stage: stopped after ${doc.timeoutMs} ms`);
    process.exit(124);
  }
  process.exit(code ?? (sig ? 1 : 0));
});
child.stdin.on("error", () => {});
child.stdin.end(doc.prompt ?? "", "utf8");
