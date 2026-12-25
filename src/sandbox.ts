// One Docker Sandboxes (`sbx`) microVM, driven from the host. Everything the orchestrator does to a sandbox goes
// through here, so the list of calls is the whole host/sandbox surface:
// Every call has a time limit (LIMITS for create and copyIn, the caller's for exec, fixed ones for the rest):
//   create   no workspace path and --skills off: the sandbox mounts no host folder
//   exec     run a command inside; stdin goes in, stdout/stderr/exit code come back
//   copyIn   host -> sandbox only. There is no copy out: work leaves the sandbox by `git push` alone.
//   inspect  what sbx says the sandbox mounts, for the run log
//   stop, remove
// Measured 2026-12-08 on sbx v0.55.0, Windows 11 Home: `sbx create claude` with no path gives "Workspace: -".
// Without --skills off the sandbox mounts the sbx skills store read-only at ~/.claude/skills; with it `sbx inspect`
// says "Configured host mounts: none" and /proc/mounts holds one host entry, a read-only /etc/resolv.conf.
// `sbx exec -i` passes stdin and the command's exit code. An idle sandbox stops itself after a few minutes and the
// next exec starts it again with its files intact; --no-progress keeps that notice out of the output.

import { spawn } from "node:child_process";

export type ExecResult = { code: number; out: string; err: string; timedOut: boolean };
export type ExecOptions = { stdin?: string; timeoutMs?: number | null; cwd?: string };

/** The command that stands for `sbx`: HARNESS_SBX_CMD (a JSON array) replaces it in tests. */
export function sbxCommand(env: NodeJS.ProcessEnv = process.env): string[] {
  if (!env.HARNESS_SBX_CMD) return ["sbx"];
  const cmd = JSON.parse(env.HARNESS_SBX_CMD);
  if (!Array.isArray(cmd) || !cmd.length || !cmd.every((c) => typeof c === "string")) throw new Error("HARNESS_SBX_CMD must be a JSON array of strings");
  return cmd;
}

function run(cmd: string[], args: string[], o: ExecOptions = {}): Promise<ExecResult> {
  return new Promise((done) => {
    const child = spawn(cmd[0], [...cmd.slice(1), ...args], { cwd: o.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let out = "";
    let err = "";
    let timedOut = false;
    let settled = false;
    const finish = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(clock);
      done({ code, out, err, timedOut });
    };
    const clock = o.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill();
          // The pipes of a killed sbx can stay open; do not wait for them.
          setTimeout(() => finish(124), 2000).unref();
        }, o.timeoutMs)
      : undefined;
    // Decoded as one UTF-8 stream each: a character cut in two by a chunk boundary is put back together.
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", (e) => {
      err += `\nspawn failed: ${e.message}`;
      finish(-1);
    });
    child.on("close", (code) => finish(timedOut ? 124 : (code ?? 1)));
    child.stdin.on("error", () => {});
    child.stdin.end(o.stdin ?? "", "utf8");
  });
}

export type Sandbox = ReturnType<typeof sandbox>;

/**
 * How long the host waits for `sbx create` and `sbx cp`. Past it the sbx process is killed and the call comes back
 * with exit code 124 and timedOut, like any other call here. The 2026-12-08 run had its sandbox created and
 * inspected in 11 s; ten minutes leaves room for a first image download, whose length is not known.
 */
export const LIMITS = { createMs: 10 * 60000, copyMs: 2 * 60000 };

export function sandbox(name: string, cmd: string[] = sbxCommand(), limits = LIMITS) {
  return {
    name,
    command: cmd,
    /** `emptyDir` is the folder sbx is launched from: a disposable empty one, never a project folder. */
    create: (emptyDir: string) => run(cmd, ["create", "--no-progress", "--name", name, "--skills", "off", "claude"], { cwd: emptyDir, timeoutMs: limits.createMs }),
    exec: (argv: string[], o: ExecOptions = {}) => run(cmd, ["exec", "--no-progress", "-i", name, ...argv], o),
    copyIn: (hostPath: string, sandboxPath: string) => run(cmd, ["cp", hostPath, `${name}:${sandboxPath}`], { timeoutMs: limits.copyMs }),
    inspect: () => run(cmd, ["inspect", name], { timeoutMs: 60000 }),
    stop: () => run(cmd, ["stop", name], { timeoutMs: 120000 }),
    remove: () => run(cmd, ["rm", "--force", name], { timeoutMs: 120000 }),
  };
}
