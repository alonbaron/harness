// What test/exit-check.mjs reads off a run's own record, kept apart from the script so the tests can call it.
// Nothing here runs a command or touches the network.

const STAMP = /^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\dZ\] /;

/**
 * The lines of a run log that src/run.ts wrote, without their time stamp. The harness writes one line per message
 * and every line opens with the stamp, so a line without one is not a harness line and is left out.
 */
export const harnessLines = (log) => log.split(/\r?\n/).filter((l) => STAMP.test(l)).map((l) => l.replace(STAMP, ""));

/**
 * The stage rows a claude process stands behind. A gate row (SOURCE_OF_TRUTH.md 7.5) is a stage row the harness
 * wrote for its own --verify commands: it has no model, and the exit check's stage checks are not about it.
 */
export const modelStages = (stages) => stages.filter((s) => s.stage !== "gate");

const LENSES = ["correctness", "acceptance", "invariants", "critic"];

/**
 * "Built end to end", read off the ledger's stage rows. plan, scout, spec, build and close must have run. measure
 * and each of the four lenses of a first refute round must have returned, with the outcome ok or fail: the loop
 * carries on when one of them dies (it assumes a diff for a dead measure and counts the lenses that answered), so
 * "a refute stage ran" would pass a row that only one lens looked at.
 * Returns [{ ok, line }] in the order the exit check prints them.
 */
export function stageChecks(stages) {
  const list = (rows) => rows.map((s) => `${s.label}: ${s.outcome}`).join(", ") || "none";
  const returned = (s) => s.outcome === "ok" || s.outcome === "fail";
  const ran = (name) => {
    const rows = stages.filter((s) => s.stage === name);
    return { ok: rows.length > 0, line: `a ${name} stage ran (${list(rows)})` };
  };
  const answered = (what, rows) => ({ ok: rows.some(returned), line: `${what} returned a result (${list(rows)})` });
  return [
    ...["plan", "scout", "spec", "build"].map(ran),
    answered("the measure stage", stages.filter((s) => s.stage === "measure")),
    ...LENSES.map((lens) => answered(`the ${lens} lens`, stages.filter((s) => s.stage === "refute" && String(s.label).split(":")[1] === lens))),
    ran("close"),
  ];
}

/**
 * "Nothing reaches the host except git push", as far as the log can say it. Each check is a whole line the harness
 * wrote from its first character, never a phrase found somewhere in the log: what a stage says reaches the log too,
 * inside the lines that quote it ("  . ...", "  < ...", "loop ended: ..."), and those must not pass for these.
 * Returns [{ ok, line }] in the order the exit check prints them.
 */
export function hostChecks(log, { branch, tip }) {
  const lines = harnessLines(log);
  const shown = (l) => l ?? "(no such line in the log)";
  const created = lines.find((l) => l.startsWith("sandbox created: "));
  const mounts = (created ?? "").slice("sandbox created: ".length).split("; ");
  const empty = lines.find((l) => l === "the folder sbx was launched from holds 0 file(s)");
  const pushed = lines.find((l) => l.startsWith(`pushed ${branch} at ${tip} to `));
  const removed = lines.find((l) => /^sandbox harness-[a-z0-9-]+ removed$/.test(l));
  return [
    { ok: mounts.includes("Workspace: -") && mounts.includes("Configured host mounts: none"), line: `sbx reports no host folder in the sandbox: ${shown(created)}` },
    { ok: Boolean(empty), line: `the folder sbx was launched from is still empty: ${shown(empty)}` },
    { ok: Boolean(pushed), line: `the commits left by git push, and the remote's tip is the one the sandbox pushed: ${shown(pushed)}` },
    { ok: Boolean(removed), line: `the sandbox was removed with everything else that was in it: ${shown(removed)}` },
  ];
}
