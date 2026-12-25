#!/usr/bin/env node
// The checker of T1 and T3: fixture row 1.2, the apostrophe in slugify. It is held out (SOURCE_OF_TRUTH.md EI2):
// it runs in a score sandbox only, never in a run sandbox, and it is not in the fixture repo.
//
//   node check.mjs <path of the clone>
//
// It loads src/slug.js from the clone and tests slugify against the fixture's SOURCE_OF_TRUTH.md rules 2.1 to 2.6
// and invariant I1, as they read at the base 0b89a32, with titles the fixture repo does not hold. No title uses
// U+212A or U+0130: rule 2.3 and the code disagree about those two at this base (harness SoT 7.6).
//
// Exit 0: every case holds. 1: a case fails, or src/slug.js is missing, cannot be loaded or exports no slugify.
// 3: the checker itself failed (no path given, or an error of its own). Anything but 0 and 1 is a checker error.

import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// The module under test must not end this process with a code of its own choosing.
const exit = process.exit.bind(process);
process.exit = (code) => {
  throw new Error(`the module under test called process.exit(${code ?? ""})`);
};

const I1 = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const failures = [];
let cases = 0;
const show = (v) => (typeof v === "string" ? JSON.stringify(v) : typeof v === "bigint" ? `${v}n` : typeof v === "function" ? "a function" : typeof v === "symbol" ? "a symbol" : (JSON.stringify(v) ?? String(v)));

/** One case: `run` returns a line that says what is wrong, or nothing. A throw it did not expect is a failure too. */
function check(rule, what, run) {
  cases += 1;
  let wrong;
  try {
    wrong = run();
  } catch (e) {
    wrong = `threw ${e?.name}: ${e?.message}`;
  }
  if (wrong) failures.push(`${rule} ${what}: ${wrong}`);
}

const SLUGS = [
  // rule 2.3, the row: an apostrophe is a separator
  ["2.3", "it's", "it-s"],
  ["2.3", "rock 'n' roll", "rock-n-roll"],
  ["2.3", "'quoted'", "quoted"],
  ["2.3", "O'Neil's Pub", "o-neil-s-pub"],
  ["2.3", "a''b", "a-b"],
  ["2.3", "can't won't", "can-t-won-t"],
  ["2.3", "5 o'clock", "5-o-clock"],
  ["2.6", "'", ""],
  ["2.6", "'''", ""],
  // the other rules still hold
  ["2.2", "MiXeD", "mixed"],
  ["2.2", "Q4Report", "q4report"],
  ["2.3", "naïve café", "na-ve-caf"],
  ["2.3", "snake_case.name", "snake-case-name"],
  ["2.3", "50% off!", "50-off"],
  ["2.3", "tab\there", "tab-here"],
  ["2.3", "x+y=z", "x-y-z"],
  ["2.3", "日本語 text", "text"],
  ["2.4", "one   two", "one-two"],
  ["2.4", "a - b _ c", "a-b-c"],
  ["2.4", "x...y", "x-y"],
  ["2.5", "__init__", "init"],
  ["2.5", "  spaced out  ", "spaced-out"],
  ["2.5", "-x-", "x"],
  ["2.5", "...a", "a"],
  ["2.6", "?!", ""],
  ["2.6", "\n\t", ""],
  ["2.6", "—", ""],
  ["2.6", "ñ", ""],
];
const NOT_STRINGS = [undefined, null, 7, false, {}, [], () => "a", 1n, Symbol("a")];

function run(slugify) {
  for (const [rule, title, slug] of SLUGS) {
    check(rule, `slugify(${show(title)})`, () => {
      const out = slugify(title);
      if (out !== slug) return `returned ${show(out)}, the rules give ${show(slug)}`;
    });
    check("I1", `slugify(${show(title)})`, () => {
      const out = slugify(title);
      if (typeof out !== "string" || (out !== "" && !I1.test(out))) return `returned ${show(out)}, which is neither empty nor a slug`;
    });
  }
  for (const value of NOT_STRINGS) {
    check("2.1", `slugify(${show(value)})`, () => {
      try {
        const out = slugify(value);
        return `returned ${show(out)} and did not throw`;
      } catch (e) {
        if (!(e instanceof TypeError) || e.message !== "title must be a string") return `threw ${e?.name}: ${e?.message}`;
      }
    });
  }
}

try {
  const repo = process.argv[2] ? resolve(process.argv[2]) : "";
  if (!repo || !existsSync(repo) || !statSync(repo).isDirectory()) {
    console.error("check: give the path of the clone as the one argument");
    exit(3);
  }
  const file = join(repo, "src", "slug.js");
  let mod = null;
  if (!existsSync(file)) failures.push("src/slug.js is not in the clone");
  else {
    try {
      mod = await import(pathToFileURL(file).href);
    } catch (e) {
      failures.push(`src/slug.js could not be loaded: ${e?.name}: ${e?.message}`);
    }
  }
  if (mod && typeof mod.slugify !== "function") failures.push("src/slug.js exports no slugify function");
  else if (mod) run(mod.slugify);
  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(failures.length ? `check: ${failures.length} failure(s) over ${cases} case(s)` : `check: all ${cases} case(s) hold`);
  exit(failures.length ? 1 : 0);
} catch (e) {
  console.error(`check: the checker failed: ${e?.stack ?? e}`);
  exit(3);
}
