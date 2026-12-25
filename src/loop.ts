// Runs the alon-skills build loop (workflows/build-loop.js in the plugin) outside Claude Code's Workflow tool.
//
// The loop logic stays in the plugin, unchanged: this file is the runtime the script expects. A Workflow script is
// the body of an async function that uses five names, and they are supplied here:
//   agent(prompt, { label, phase, model, effort, schema })  -> one stage; here, whatever `runStage` does with it
//   parallel([fn, ...])                                     -> the stages one after another (serial, the default), or
//                                                              side by side (serial: false, the --parallel-lenses run)
//   log(text), args, budget                                 -> the run log, the loop's options, no token budget
// So the prompts, schemas, lens gating and the fix/arbiter rounds are the ones the Claude Code run uses, and the
// orchestrator, not the Workflow tool, decides how a stage runs (audit section 7.1).

import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";

export type StageOptions = { label: string; phase: string; model: string; effort: string; schema: object };
/** `share`: how many stages run side by side with this one, itself included; what is left of a cap is split by it. */
export type RunStage = (prompt: string, options: StageOptions, share: number) => Promise<unknown>;
export type LoopResult = { tasks: unknown[]; stoppedBecause: string; next?: string };

const AsyncFunction = (async () => {}).constructor as new (...names: string[]) => (...values: unknown[]) => Promise<unknown>;

/** serial: one stage at a time; a stage keeps its caller's share, so it is given all that is left of a cap. */
export async function runLoop(scriptPath: string, args: object, runStage: RunStage, log: (text: string) => void, { serial = true }: { serial?: boolean } = {}): Promise<LoopResult> {
  const source = readFileSync(scriptPath, "utf8").replace(/^export (const meta\b)/m, "$1");
  // The script must stay self-contained: an import or another export would not run as a function body.
  if (/^(import|export)\s/m.test(source)) throw new Error(`${scriptPath} has an import or an export besides "export const meta"; the harness cannot run it`);
  const shares = new AsyncLocalStorage<number>();
  const agent = (prompt: string, options: StageOptions) => runStage(String(prompt), options, shares.getStore() ?? 1);
  const parallel = async (fns: Array<() => Promise<unknown>>) => {
    if (!serial) return Promise.all(fns.map((fn) => shares.run((shares.getStore() ?? 1) * fns.length, fn)));
    const results: unknown[] = [];
    for (const fn of fns) results.push(await fn());
    return results;
  };
  const budget = { total: 0, remaining: () => Number.POSITIVE_INFINITY };
  const result = await new AsyncFunction("agent", "parallel", "log", "args", "budget", source)(agent, parallel, log, args, budget);
  if (!result || typeof result !== "object" || typeof (result as LoopResult).stoppedBecause !== "string") throw new Error("the build-loop script returned no stoppedBecause");
  return result as LoopResult;
}
