#!/usr/bin/env node
// The checker of T2: fixture row 1.3, truncateSlug. It is held out (SOURCE_OF_TRUTH.md EI2): it runs in a score
// sandbox only, never in a run sandbox, and it is not in the fixture repo.
//
//   node check.mjs <path of the clone>
//
// It loads src/slug.js from the clone and tests truncateSlug against the fixture's SOURCE_OF_TRUTH.md rules 3.1 to
// 3.4 and invariants I1 and I2, as they read at the base 283c36c, with cases the fixture repo does not hold; then
// that slugify still follows rules 2.1 to 2.6. Rule 3.1 is read as written: a slug that is not a string does not
// satisfy I1, so it throws that TypeError. No case passes two bad arguments at once, because the rules do not say
// which error comes first. No title uses U+212A or U+0130: rule 2.3 and the code disagree about those two at this
// base, and a result of this row may settle it either way (harness SoT 7.6).
//
// Exit 0: every case holds. 1: a case fails, or src/slug.js is missing, cannot be loaded or lacks an export.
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
const show = (v) => (typeof v === "string" ? JSON.stringify(v) : typeof v === "number" ? String(v) : (JSON.stringify(v) ?? String(v)));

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
/** A case that must throw `type` with exactly `message`. */
function throws(rule, what, type, message, call) {
  check(rule, what, () => {
    try {
      const out = call();
      return `returned ${show(out)} and did not throw`;
    } catch (e) {
      if (!(e instanceof type) || e.message !== message) return `threw ${e?.name}: ${e?.message}`;
    }
  });
}

const TRUNCATED = [
  // rule 3.3: max characters or fewer, unchanged
  ["3.3", "abc", 3, "abc"],
  ["3.3", "abc", 99, "abc"],
  ["3.3", "a-b-c", 5, "a-b-c"],
  ["3.3", "", 4, ""],
  ["3.3", "x", 1, "x"],
  ["3.3", "0", 1, "0"],
  ["3.3", "abcdefg", 8, "abcdefg"], // I2: max - 1 characters
  ["3.3", "abcdefg", 7, "abcdefg"], // I2: max characters
  // rule 3.4: the first max characters, then no trailing hyphen
  ["3.4", "abcdefg", 6, "abcdef"], // I2: max + 1 characters
  ["3.4", "one-two-three", 3, "one"],
  ["3.4", "one-two-three", 4, "one"],
  ["3.4", "one-two-three", 5, "one-t"],
  ["3.4", "one-two-three", 7, "one-two"],
  ["3.4", "one-two-three", 8, "one-two"],
  ["3.4", "one-two-three", 12, "one-two-thre"],
  ["3.4", "ab-cd", 3, "ab"],
  ["3.4", "abcdef", 2, "ab"],
  ["3.4", "a-b", 2, "a"],
  ["3.4", "a-b", 1, "a"],
  ["3.4", "x1-y2-z3", 6, "x1-y2"],
];
const BAD_SLUGS = ["Abc", "a--c", "-ab", "ab-", "--", "a c", "a.c", "a-B", " a", "ñ", undefined, null, 5, true, {}, ["ab"]];
const BAD_MAX = [0, -3, 2.5, NaN, Infinity, "3", null, undefined];
const SLUGS = [
  ["2.2", "MiXeD", "mixed"],
  ["2.3", "it's", "it-s"],
  ["2.3", "rock 'n' roll", "rock-n-roll"],
  ["2.3", "naïve café", "na-ve-caf"],
  ["2.3", "snake_case.name", "snake-case-name"],
  ["2.4", "one   two", "one-two"],
  ["2.5", "__init__", "init"],
  ["2.6", "?!", ""],
];

function run(slugify, truncateSlug) {
  for (const [rule, slug, max, expected] of TRUNCATED) {
    const what = `truncateSlug(${show(slug)}, ${show(max)})`;
    check(rule, what, () => {
      const out = truncateSlug(slug, max);
      if (out !== expected) return `returned ${show(out)}, the rules give ${show(expected)}`;
    });
    check("I1", what, () => {
      const out = truncateSlug(slug, max);
      if (typeof out !== "string" || (out !== "" && !I1.test(out))) return `returned ${show(out)}, which is neither empty nor a slug`;
    });
    check("I2", what, () => {
      const out = truncateSlug(slug, max);
      if (typeof out !== "string" || out.length > max) return `returned ${show(out)}, longer than ${max}`;
    });
  }
  for (const value of BAD_SLUGS) throws("3.1", `truncateSlug(${show(value)}, 5)`, TypeError, "slug is not a valid slug", () => truncateSlug(value, 5));
  for (const value of BAD_MAX) throws("3.2", `truncateSlug("hello", ${show(value)})`, RangeError, "max must be a positive integer", () => truncateSlug("hello", value));
  for (const [rule, title, slug] of SLUGS) {
    check(rule, `slugify(${show(title)})`, () => {
      const out = slugify(title);
      if (out !== slug) return `returned ${show(out)}, the rules give ${show(slug)}`;
    });
  }
  for (const value of [undefined, 7, {}]) throws("2.1", `slugify(${show(value)})`, TypeError, "title must be a string", () => slugify(value));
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
  if (mod) {
    for (const name of ["slugify", "truncateSlug"]) if (typeof mod[name] !== "function") failures.push(`src/slug.js exports no ${name} function`);
    if (!failures.length) run(mod.slugify, mod.truncateSlug);
  }
  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(failures.length ? `check: ${failures.length} failure(s) over ${cases} case(s)` : `check: all ${cases} case(s) hold`);
  exit(failures.length ? 1 : 0);
} catch (e) {
  console.error(`check: the checker failed: ${e?.stack ?? e}`);
  exit(3);
}
