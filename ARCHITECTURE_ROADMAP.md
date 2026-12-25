# harness — Architecture and Roadmap

This file has three parts. **Part A** (sections 0 to 7) is Phase 5, the roster: approved, and unchanged by Part B. **Part B** (sections 8 to 16) is Phase 6, the build-loop eval: approved by Alon on 2026-12-10. **Part C** (sections 17 to 19) is task profiles in the harness runtime: proposed on 2026-12-14, not confirmed.

# Part A. Phase 5: the roster

The roster was removed on 2026-12-15 (Alon's decision, tracker and roster removal); claude-skills `scripts/tracker.mjs --ledger` is the single viewer. Part A stays as the record of what was built.

Version: 0.1 · Status: **approved by Alon, 2026-12-09, with the defaults of SoT section 5** · Owner: Alon Baron · Written: 2026-12-09

Contract: [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md) · Tasks: [TODO_WORKFLOW.md](TODO_WORKFLOW.md) · Rules: [CLAUDE.md](CLAUDE.md) · Phase plan: [docs/phase-1-audit.md](docs/phase-1-audit.md) section 6

Alon approved this document as written on 2026-12-09. Every new file, flag and attribute it names was approved design then. It was built in Phase 5 and removed on 2026-12-15. Every reference to an existing file was read on 2026-12-09 at harness `a9e8f5f` and claude-skills `88f7761`.

## 0. Executive context

Phases 2 to 4 gave the harness rules it enforces, a ledger and its own runtime, but nowhere to watch a run. Today a live run is a terminal scrolling `runs/<id>.log`, and a finished one is `ledger.mjs report` or a one-run page from `tracker.mjs --ledger`.

Phase 5 adds the roster: a small generator that reads the ledgers in `runs/` and writes plain HTML files. There is an index of runs, and a page per run with one card for each agent. While a run is going, a watcher rewrites that run's page every two seconds and the page reloads itself. The roster opens no port, installs nothing and cannot change a run.

Audit row 5 assumed two things the code does not have. It names a live OTel stream, and the export is a batch over finished stages. It names the workflow-watch cards, and Node cannot import them as they stand. Alon settled the first on 2026-12-09: the ledger is the live source. The second has a fix that needs no change in claude-skills, tested the same day.

A stage reports once, when its process exits, and that limits what a live card can show: who is running and for how long, but not what it is doing. The model and effort of a running stage are in the log and not in the ledger, which is why the page also shows the log's last lines.

## 1. Tech stack

| Layer | Tech | Role |
|---|---|---|
| Runtime | Node 24 or newer, running `.ts` files as they are (`package.json` `engines`; [README.md](README.md) "Run") | The generator and the watcher. No build step. |
| Dependencies | none | `package.json` has no `dependencies` today and gets none. |
| Ledger reading | claude-skills `scripts/ledger.mjs`: `ledgerFiles` (`:462`), `readLedger` (`:427`), `summarize` (`:487`) | Loaded from the `--plugin` checkout, as `src/run.ts:130` loads `openLedger`. |
| Cards | claude-skills `mods/workflow-watch/hooks/cards.ts`: `linesPanel` (`:130`), `usagePanel` (`:183`) | SVG strings with their own dark and light styles (`:22-25`). |
| Text helpers | claude-skills `mods/workflow-watch/hooks/journal.ts`: `summarize` (`:983`), `elapsed` (`:1042`), `fmtTokens` (`:1143`) | The file has no `$` and no runtime import (`journal.ts:1-3`), and Node loads it as it is (tested 2026-12-09). |
| Module loading | `module.registerHooks` resolve hook | Lets Node resolve `cards.ts`'s extensionless `./journal` import (SoT D6). |
| Output | static HTML files with inline SVG, inline CSS, one inline script | Opened from disk in a browser. |
| Tests | `node --test`, as today (`package.json` `scripts.test`) | Plus one exit-check script (section 7). |

## 2. Data

The roster has no storage of its own. This section is what it reads and what it derives.

### 2.1 Ledger rows read

Row format: claude-skills `scripts/ledger.mjs:18-41`. Fields the roster uses, checked against the three ledgers in `runs/` on 2026-12-09:

| Row | Fields used | Observed in harness ledgers |
|---|---|---|
| `run` | `id`, `repo`, `branch`, `task`, `tasks`, `maxCost`, `maxMinutes`, `pid`, `at`, `driver` | `driver: "harness"`, `repo` an https URL, `pid` a number |
| `stage-start` | `session`, `key`, `stage`, `label`, `phase`, `at` | `key` is `s1`, `s2`, …; `agentId` is null |
| `stage` | the same, plus `alias`, `model`, `effort`, `tokens`, `usd`, `turns`, `startedAt`, `endedAt`, `durationMs`, `outcome`, `result` | `tools` null, `toolTrail` empty, `measured` true |
| `session` | `usd`, `turns`, `outcome`, `reason`, `stagesWithoutCost` | one session per harness run (`src/run.ts:144`); the roster does not assume one |
| `run-end` | `outcome`, `reason`, `usd`, `durationMs`, `sessionsWithoutCost`, `stagesWithoutCost` | missing in `20261208T135141517Z-19304.jsonl` (killed run) |

The roster reads rows only through `readLedger` and `summarize`. It never parses a ledger line itself.

### 2.2 Log lines read

`runs/<id>.log`, written by `say` (`src/run.ts:138-143`): one line per message, `[YYYY-MM-DD HH:MM:SSZ] text`, control characters already replaced by spaces. The roster reads the last 12 lines and shows them as written, escaped, in a `<pre>`. It does not parse them (SoT D8). [README.md](README.md) says of this text: "It is still text a stage chose: read it as that." The page says the same above the log.

### 2.3 View model

Pure data, built fresh on each pass. Definitions and state rules: [SOURCE_OF_TRUTH.md §2](SOURCE_OF_TRUTH.md#2-domain-model).

```
Site      { generatedAt, runs: RunView[], totals }            totals: runs, how many in each state, usd (the sum of the runs' usd), what it misses
RunView   { id, state, repoName, branch, task, startedAt, elapsedMs, usd, usdIsShort, turns,
            caps: { maxCost, maxMinutes }, reason, seats: SeatView[], logTail: string[], error? }
SeatView  { name, state, appearances: AppearanceView[] }      newest appearance last
AppearanceView { label, state, elapsedMs, alias?, model?, effort?, usd?, turns?,
                 tokens?, resultLine? }                       resultLine = journal.ts summarize(label, result)
```

`?` marks a field that is absent until the stage row lands, or when the row carries null. Absent is drawn as `—` (SoT I3).

### 2.4 Files written

| File | When written | Carries the reload script |
|---|---|---|
| `<out>/index.html` | every pass in which a run is live, any ledger changed, or a ledger that was listed on the last pass is gone | while any run is live |
| `<out>/<run id>.html` | first pass; then whenever that run is live or its ledger or log changed size or mtime. Also when the run it links to as newer or as older is no longer the same one (a run started after it, or a ledger beside it went away): the page is written again for its links, though its own ledger did not change | while that run is live |

A run id becomes a file name only if it matches `^[A-Za-z0-9_-]+$` (the shape `ledger.mjs:56` uses for ids). A ledger file whose name does not match is listed on the index with no link and the reason.

## 3. Generator

### 3.1 Structure

| Module | Responsibility | Fails how, and then what |
|---|---|---|
| `src/plugin-cards.ts` | Registers the resolve hook; imports `ledger.mjs`, `cards.ts`, `journal.ts` from `--plugin`; checks that the eight functions the roster calls exist. | A missing file or export: exit 2 before anything is written, naming the file and the export. Same pattern as `src/run.ts:128-129`. |
| `src/roster-view.ts` | Ledgers and log tails in, `Site` out. Pure: takes `now` as an argument, reads no clock. Holds the state rules, the seat grouping and the formatters. | A ledger that throws while folding becomes a `RunView` with `error` set; the others are unaffected (SoT I5). |
| `src/roster-page.ts` | `Site` in, HTML strings out. Calls the cards. Holds the page-level escape, the CSP and the reload script. Pure. | A card that throws is replaced by its text lines in a `<pre>`; the page is still returned. |
| `src/roster.ts` | The command line and the watch loop: list ledgers, read, build the view, write the pages atomically inside `--out`. The only module that touches the disk or the clock. | A write that fails is reported on stderr and tried again on the next pass; a single pass (no `--watch`) exits 1. |

### 3.2 Command line

```
node src/roster.ts --plugin <alon-skills checkout> [--runs <dir>] [--out <dir>] [--watch] [--theme dark|light]
```

| Flag | Default | Meaning |
|---|---|---|
| `--plugin <path>` | required | The alon-skills checkout, as for `src/run.ts`. |
| `--runs <dir>` | `runs/` beside `src/` | Where the ledgers and logs are. The same default as `src/run.ts:104`. |
| `--out <dir>` | `<runs>/roster` | Where the pages go. Created if missing. |
| `--watch` | off | Keep going: one pass every 2 s until Ctrl+C. Without it: one pass, print the index path, exit. |
| `--theme dark\|light` | `dark` | The cards' theme, and the page colors to match. |
| `--help` | | The comment block under the shebang, as `src/run.ts` prints its own. |

Exit codes: 0 a pass completed (or the watcher was stopped with Ctrl+C); 1 a page could not be written in a single pass; 2 bad arguments, or the plugin checkout lacks what the roster needs.

On start the roster prints one line: the index's path as a `file://` URL. It opens no browser (SoT I6).

### 3.3 One pass

| Step | What | Reads | Writes |
|---|---|---|---|
| 1 | `ledgerFiles(runs)`; stat each ledger and its `.log` | directory, file sizes and mtimes | |
| 2 | For each run that is new, changed since the last pass, or was live on the last pass: `readLedger`, read the log's tail | `<id>.jsonl`, `<id>.log` | |
| 3 | Build `Site` with the current time | | |
| 4 | Draw and write the page of each run from step 2, and of each run whose newer or older neighbour is no longer the same run: its page carries a link to each, so it changes with them | | `<out>/<id>.html` (temp file, then rename) |
| 5 | If step 2 touched any run, or a ledger that was listed on the last pass is gone: draw and write the index | | `<out>/index.html` (temp file, then rename) |

A run that has ended gets one last page, without the reload script. The browser's next reload lands on it and stops reloading.

### 3.4 Page contract

What a test, or a later tool, may rely on in the HTML:

| Element | Attributes |
|---|---|
| `<main>` on a run page | `data-run="<id>"`, `data-run-state="live\|done\|failed\|cap:max-cost\|cap:max-minutes\|interrupted\|unfinished\|…"`, `data-generated-at="<ISO time>"` |
| `<section>` per seat | `data-seat="<name>"`, `data-state="live\|lost\|ok\|fail\|disputed\|empty\|died\|cut"`, `data-appearances="<n>"`. The attribute keeps the ledger's eight states; the card shows five words (4.4). Holds the card, its text alternative and one `<details>`. |
| `<title>` | starts with the state glyph and word (4.2) |
| `<tr>` per run on the index | `data-run`, `data-run-state`; its first cell holds `<a href="<id>.html">` |
| `<meta http-equiv="Content-Security-Policy">` | on every page (SoT I2) |
| `<script>` | present only on a page that is live; exactly one |

### 3.5 Failure paths

| What fails | What the reader sees | What happens next |
|---|---|---|
| `--plugin` is not an alon-skills checkout, or its cards changed shape | exit 2 with the missing file or export named; no page written | Fix the path or update the roster to the new card. |
| `runs/` is empty or missing | an index that says no run has been written yet, with the `src/run.ts` command | The watcher keeps looking. |
| A ledger's last line is half written | that line is skipped (`ledger.mjs:61-77`); the stage shows as live for one more pass | The next pass reads the whole line. |
| A ledger has no run row | the run is listed by its file name, state `unfinished`. Any stage rows the ledger holds are still drawn as seats, an open one as `lost`: zero seats would say that no agent ran (decided 2026-12-09) | |
| A ledger cannot be read at all | the index lists it with the error; its page is not written | Tried again when the file changes. |
| The log is missing | the page has no LOG section | |
| A card builder throws on some input | that card's text in a `<pre>`, and a line saying the card could not be drawn | The rest of the page is drawn. |
| The driver is killed mid-run | from the next pass the run is `unfinished` and its open seats read `lost: never closed` | The page loses its reload script. |
| The driver's pid is reused by another process | the run reads `live` until it has been silent for its bound (65 min with no `--max-minutes`, `maxMinutes + 5` with one), then `unfinished` (SoT I4) | |
| The watcher is stopped while a run is live | within three intervals the open page shows "not updated since HH:MM:SS; the watcher may have stopped" | Start the watcher again; the page recovers on its next reload. |
| A page cannot be written (disk, permissions) | the old page stays; stderr names the file | Tried again on the next pass. |
| Two watchers run on the same `--out` | both write the same content; each write is a rename, so no page is ever half of one and half of the other | Nothing to do. |

## 4. Frontend

Two page types. Both are one self-contained file: inline CSS, inline SVG cards, no image, no font file, no remote request. Section 4.7 holds the ux-designer review of 2026-12-09; its fixes are already written into 4.1 to 4.6.

You open these pages to check on a run nobody is watching, so they answer two things first: whether anything is wrong, and how much of the caps is left. The blocks below are ordered for that.

### 4.1 The index: past runs

`index.html`. A real `<table>` with a `<caption>`, `<th scope="col">` headers and the run cell as `<th scope="row">`. Newest run first. Live runs are not moved to the top: the newest run is the live one in every case but a second run started while the first is still going, and a list that reorders under the reader is worse than one that does not. Figures are right-aligned in tabular numerals.

| Column | Content | Example from `runs/` today |
|---|---|---|
| Run | start time (local) as the link to the run's page; the full run id under it in small monospace | `2026-12-09 13:38` · `20261209T113820416Z-18028` |
| State | glyph and word (4.4). Second column, because it is what the eye looks for. | `✓ done` |
| Repo | last path segment of the URL, `.git` dropped | `harness-fixture` |
| Branch · task | | `feature/slug` · `1.2` |
| Agents | seats; while live, how many are live | `10` |
| Time (m:ss) | from the run-end row or, live, from now | `3:05` |
| Cost | reported dollars. When the run-end row counts a session or stage without a cost, the figure is a lower bound and reads `≥ $3.47`. A run with no run-end row shows what its finished stages reported, as a lower bound while a stage is still running or when one that is over reported none (SoT 2.2). | `$3.47` |
| Caps | `$<maxCost>` · `<maxMinutes> min`, or `none` | `$8 · 20 min` |

Above the table: a line that names any live run with a link to it, then one line of totals: runs, how many in each state, dollars reported, and in words what the total misses ("1 stage reported no cost", "1 stage still running"). The dollars are the sum of the Cost column: `summarize()` over the runs that ended, plus what the finished stages reported in each run that has no run-end row (decided 2026-12-09: `summarize()` adds session rows only, and a live or a killed run has none, so it counted for $0.00).

Empty state: "No run has been written to `<full path of runs>` yet. Start one with:" followed by the `src/run.ts` command from [README.md](README.md).

A ledger that could not be read is a row of its own: the file name, "could not be read: `<error>`", and "it is tried again when the file changes".

### 4.2 The run page: the roster

`<run id>.html`. The `<title>` leads with the state, so a background tab shows it: `● 4 live · harness-fixture 1.2`, `✓ done · …`, `× failed · …`. Top to bottom:

| Block | Built with | Content |
|---|---|---|
| Status line | HTML, sticky at the top | on a live page only. "Live. Updated 13:39:05." and a `<button>`: Pause. Paused: "Paused at 13:39:05." and Resume; the time is when the page on screen was generated, the same one the Live line shows, not when Pause was pressed. Held: "Holding while you select or read." Stale: the warning from 3.5, as `role="alert"`. |
| Navigation | HTML | `<h1>`: start time, repo, task. A link back to the index. Links to the newer and the older run, each labelled with its direction and start time. |
| RUN | `linesPanel("RUN <id>", "<state>", lines)` | Line 1: the tally, `4 live · 5 done · 1 failed`. Then one line per seat in trouble, named: `× refute:security failed`. Then repo, branch, task; the reason the run ended; started, elapsed. For a run that did not end `done`: the sandbox's name (`harness-<id in lower case>`, `src/run.ts:133`) and that it was left for inspection, as [README.md](README.md) "What one run does" says; for an `unfinished` run, that it may still exist. |
| CAPS | `usagePanel` | Two meters: cost against `--max-cost`, time against `--max-minutes`. Each reads both numbers and the share: `$3.47 of $8.00 · 43%`. A cap that was not set reads `no cap` with no meter. Figures line: agents, stages, turns, output and input tokens. |
| AGENTS | one `linesPanel` per seat, in a CSS grid | 4.3. Before the first stage starts: "No agent has started yet. The sandbox is being set up; the log below shows where it is." |
| LOG | HTML `<pre>`, full width, wrapping | The log's last 12 lines, oldest first, as written, UTC times kept with their `Z`. Above it: "Text the run wrote, shown as written. Times are UTC." It is not a card: a card cuts a line after four rows (`cards.ts:75`) and log lines run to 170 characters. |
| Footer | HTML | the command for the timeline view of the same run (`node ../claude-skills/scripts/tracker.mjs --ledger runs/<id>.jsonl`), the local time zone, generated-at |

`usagePanel` draws its rule as `USAGE` (`cards.ts:204`, fixed). The block is called CAPS here; the card will read USAGE until that word can be passed in. Its meters turn amber at 60% and red at 85% (`cards.ts:192`), which suits a cap.

### 4.3 One agent card

Each seat is a `<section>` holding the card and, under it, a `<details>` with the newest appearance's whole result.

`linesPanel(label, right, lines, theme)`:

| Part | Content | Done seat, from run `…-18028` | Live seat |
|---|---|---|---|
| Rule, left | seat name, upper case | `REFUTE:INVARIANTS` | `REFUTE:INVARIANTS` |
| Rule, right | alias · effort | `OPUS · HIGH` | (empty: SoT D8) |
| Line 1 | state glyph and word, time, cost, turns, tokens out, tokens in | `✓ done 0:14 · $0.44 · 5 turns · 1.1k out · 182k in` | `● live 0:09` |
| Line 2 | the result in one line: `journal.ts` `summarize(label, result)`. For a seat with no result, why (4.4). | `PASS blocking=0 advisory=2 testsRan=false` | `no result yet` |
| Line 3 | model id, only when it adds to the alias | `claude-opus-5-5` | |
| Lines 4+ | earlier appearances, newest first, one line each: glyph, label suffix, state word, time, cost. None in that run; the shape is `× r1 failed 0:17 · $0.45`. | | |

Tokens in is `input + cacheRead + cacheWrite`, as `ledger report` sums it (`ledger.mjs:504`).

Line colors come from `linesPanel` itself: a line that starts with `✓`, `●`, `?` or `×` and a space takes that glyph's tone (`cards.ts:70`, `:104-108`). The roster writes no line with six or more leading spaces and none that starts with `○`: both draw in the `faint` class, which fails contrast (4.7, U4).

Around the card, the page's own CSS marks the two states that need finding among ten cards: a live seat gets a 2 px accent outline, a seat in trouble a 2 px red one. The card inside is unchanged.

`<details>`, closed by default: summary "Full result"; inside, the result as indented JSON in a `<pre>`, escaped. This is where the advisory findings of a refute lens are read in full; the card's line 2 only counts them.

### 4.4 States

Five words, each always with its glyph. Why a seat has no result goes on line 2, not into more state words.

| Appearance state (SoT 2.3) | Glyph and word | Line 2 | Tone |
|---|---|---|---|
| live | `● live` | `no result yet` | accent; accent outline |
| ok | `✓ done` | the result line | accent |
| disputed | `? disputed` | the result line (`fixed=… disputed=…`) | amber band |
| fail | `× failed` | the result line | red; red outline |
| empty | `× no result` | `returned nothing` | red; red outline |
| died | `× no result` | `its process died before it returned` | red; red outline |
| cut | `× no result` | `the session ended before it returned` | red; red outline |
| lost | `× no result` | `the run was killed before it returned; no cost was reported` | red; red outline |

| Run state (SoT 2.2) | Glyph and word | Reason shown |
|---|---|---|
| live | `● live` | |
| done | `✓ done` | the run-end row's `reason` (`reached maxTasks=1`) |
| failed | `× failed` | the run-end row's `reason` |
| cap:max-cost | `× stopped at cost cap` | the run-end row's `reason` |
| cap:max-minutes | `× stopped at time cap` | the run-end row's `reason` |
| interrupted | `× interrupted` | the run-end row's `reason` |
| unfinished | `× unfinished` | `the driver stopped without closing the run` |
| anything else, except `live` and an empty outcome (the `?` row) | `× <the string>` | the run-end row's `reason` |
| `?`: a run-end row whose outcome is `live` or empty (SoT 2.2) | `× ?` | the run-end row's `reason` |

### 4.5 Which workflow-watch cards are reused

All of `mods/workflow-watch/hooks/cards.ts`'s exports, and the three `journal.ts` helpers:

| Export | Where | Reused | For, or why not |
|---|---|---|---|
| `linesPanel` | `cards.ts:130` | **yes, unchanged** | RUN and each agent card. A rule plus text lines is all a seat needs. |
| `usagePanel` | `cards.ts:183` | **yes, unchanged** | CAPS. It takes `{ meters, figures }` and knows nothing about where they came from. |
| the two themes | `cards.ts:22-25` | **yes**, through the cards | The page's own background and text use the same six colors, repeated in the page CSS (they are not exported). |
| `summarize` | `journal.ts:983` | **yes, unchanged** | The result line. It already knows all ten stage roles. |
| `elapsed`, `fmtTokens` | `journal.ts:1042`, `:1143` | **yes, unchanged** | `0:46`, `4.2k`. |
| `turnEntry` | `cards.ts:224` | no | Its head row prints a tool count (`:151`, `:251`); a harness row has none (`ledger.mjs:255`), so it would read `0 tools`. It also expects a turn number where a stage has a label. |
| `sessionRule` | `cards.ts:139` | no | Its text is fixed to `SESSION <run>` (`:147`) and it takes the mod's `Watch`. |
| `nowPanel` | `cards.ts:155` | no | Built around a turn and the plan an agent declared; a harness stage declares none. |
| `signalPanels` | `cards.ts:278` | no | Reads `Signals` from a session log; a harness run has no session log. |
| `turnsRule` | `cards.ts:209` | no | Fixed to `TURNS`. |
| `setWidth`, `W` | `cards.ts:9-15` | not called | The cards stay on their 440 grid. A grid column is 440 px, or the viewport's width when that is less, so card text renders at its own 12 px on a desktop and the page never scrolls sideways. |
| `KIND_FILL` | `cards.ts:19` | no | Terminal timeline bars. |

The index and the log are HTML, not cards: a table needs links, and a log needs its whole lines.

The cards are the mod's internal code, at version 0.11.6 today (`mods/workflow-watch/.claude-plugin/plugin.json`). They can change under the roster. The start-up check in `src/plugin-cards.ts` (3.1) and the per-card fallback (3.5) are what the roster does about that.

### 4.6 Reload, pause, stale

| | |
|---|---|
| Interval | 2 s, the same as the watcher's pass and the mod's own tick (`register.tsx:347`) |
| Mechanism | one inline script: `location.reload()` after the interval, unless paused or held |
| Pause | a `<button>` in the status line; the choice lives in the URL fragment (`#paused`), so a reload keeps it and no storage is used |
| Status line | the first thing in `<main>` on a live page: the state as text (`role="status"`), the stale notice (`role="alert"`) and the button. It is hidden until the script shows it. It stays at the top while the page scrolls, with `scroll-padding-top` so a focused control stops below it; in a window under 480 px high it sits in the flow instead. |
| Held | no reload fires while the reader is in the middle of something: text is selected, a "Full result" is open, or keyboard focus is on a link, a button or the summary of a "Full result" (`a`, `button`, `summary`). The status line says so, and the button reads Resume. Escape, or Resume, lets go. With keyboard focus on the button itself the page holds as well, so the button can be pressed, and it still reads Pause. |
| What reloads | only the script's timer. An event (focus moving, a selection changing, a disclosure closing) redraws the status line and no more, so the moment between one link and the next is never the moment the page goes. A pointer that is down keeps the page for up to one interval, so a click is not cut in two. |
| Hidden tab | reloading goes on, so the tab's title stays true |
| Stale | the script compares the clock with `data-generated-at`; past three intervals it shows the warning in the status line and puts `stale` first in the title. The page keeps reloading, so it recovers when the watcher is back. The warning is an alert once: the fragment `#stale` keeps the next reload from announcing it again. A page that is paused, held or due to reload is not judged stale. |
| The index | carries the same status line and script while any run is live (2.4). With no run live it has no script, so it does not notice a new run until it is reloaded by hand. |
| When the run ends | the last page has no script; reloading stops by itself |
| Motion | none. No pulsing dot, no transition; the page has nothing for `prefers-reduced-motion` to switch off. |
| Without JavaScript | the page is a correct snapshot with its generated-at time; the reader reloads by hand |

### 4.7 UX review, 2026-12-09

Run with the ux-designer skill on this section before any code. Contrast was computed from the hex values in `cards.ts:22-25` with the WCAG formula; nothing was rendered, so everything here is a review of a spec, not of a screen. Task 5.5 repeats the check on the real pages.

| # | Severity | Finding | Fix, and where it is written |
|---|---|---|---|
| U1 | high | A full reload every 2 s takes away a text selection, closes an open disclosure and drops keyboard focus. Copying a commit hash off a card becomes a race. (WCAG 2.2.2 is met by Pause alone; this is usability.) | The hold rules in 4.6. |
| U2 | high | With ten or more seats in start order, the one that failed can be below the fold, and a background tab says nothing. | The tally and the named trouble lines at the top of RUN (4.2); the state first in `<title>` (4.2); outlines on live and failed seats (4.3). Seats still do not reorder. |
| U3 | high | An SVG card is a poor text alternative by itself, and it cuts a line after four rows with no way to the rest. | Each seat is a `<section>` with a visually hidden `<h2>` (the seat name) and its lines as visually hidden text, uncut, with `unknown` where the card draws `—`; the SVG is `aria-hidden`. The whole result is one disclosure away (4.3). |
| U4 | high | Contrast of the cards' own text colors on their backgrounds: dark theme ink 13.6, accent 12.0, amber 9.7, red 7.5, mute 5.1, **faint 2.3**; light theme ink 14.3, red 5.9, accent 4.7, **amber 4.4, mute 4.2, faint 2.5**. WCAG 1.4.3 needs 4.5. | Dark is the default theme, and passes everywhere the roster draws. The roster never draws in `faint` (4.3). The light theme's mute and amber are the mod's palette and stay as they are (SoT N1): `--theme light` is offered with that known gap, and it is listed in [TODO_WORKFLOW.md](TODO_WORKFLOW.md) "Not scheduled". |
| U5 | medium | Eight state words (`died`, `cut off`, `never closed`, `no result`, …) ask the reader to learn the ledger's vocabulary. | Five words; the cause moves to line 2 (4.4). |
| U6 | medium | `+?` after a cost is the ledger report's shorthand and reads as noise. | `≥ $3.47`, and the totals line says in words what is missing (4.1; SoT I3). |
| U7 | medium | State was the fourth column of the index. | Second column (4.1). |
| U8 | medium | A log tail inside a 440 px card wraps a 170-character line to three rows and can cut it. | LOG is a full-width `<pre>` (4.2). |
| U9 | medium | A trouble state with no next step. | A run that did not end `done` names its sandbox and says it was left for inspection (4.2). An unreadable ledger says it will be tried again (4.1). |
| U10 | low | Local time on the page, UTC in the log. | The log keeps its `Z` and its heading says UTC; the footer names the local zone (4.2). One zone everywhere would be cleaner; SoT C6. |
| U11 | low | Card text is 12 px monospace, under the 16 px a body text wants. | It is the mod's console style and scales with browser zoom. The page's own HTML text is 16 px; buttons and links are at least 24 px tall (WCAG 2.5.8) with a visible focus ring. `<html lang="en">`; times in HTML are `<time datetime>`. |

Not reviewed here, because nothing existed to look at yet: real rendering in a browser, a screen reader pass, and the page at 400% zoom. Task 5.5 did the first and the third (4.8). The screen reader pass is still open.

### 4.8 UX review of the real pages, 2026-12-09

Run with the ux-designer skill on pages the roster wrote. `src/roster.ts --watch` ran over a scratch copy of `runs/` with one more run in flight: a stand-in script that writes a ledger through the real `openLedger`, with no sandbox and no model. A throwaway server on 127.0.0.1 served the pages to the browser pane of the Claude desktop app, which is Chromium. Dark theme only.

What was looked at and held up:

| Check | Result |
|---|---|
| Rendering at 800 px wide | the index and a live run page draw as 4.1 to 4.3 describe; live and failed seats are outlined; the title follows the state |
| 320 × 256 px, which is 1280 × 1024 at 400% zoom | the run page has no sideways scroll; the index's table scrolls inside its own box; the status line sits in the flow |
| Contrast, from the computed colors | status text 13.6, stale notice 7.5, links 12.0, button label 13.6, button border 5.1, footer 5.1; WCAG 1.4.3 needs 4.5 |
| The button | 88 × 30 px (WCAG 2.5.8 needs 24) |
| Pause, Resume | Pause puts `#paused` in the address and the page stayed on one generated-at time for 6 s; Resume reloaded at once |
| Hold | an open "Full result" held the page for 7 s with "Holding while you select or read." and Resume; Escape let go |
| Stale | with the watcher stopped, the notice and `stale ·` in the title showed within 12 s of the last write, in red with its words |
| Scroll position | a page scrolled to 1200 px was still there after three reloads |

What it found:

| # | Severity | Finding | What was done |
|---|---|---|---|
| V1 | high | Tab from one held control to the next reloaded the page at once. Between the two, focus is on nothing, and the script reloaded from the event. Seen: 5 s on the button, Tab, and the page was a new one with focus gone. | Only the timer reloads (4.6). Seen after the fix: 18 s of Tab and Shift+Tab on one generated-at time. Commit 53689d5. |
| V2 | medium | A press and its release can fall on either side of a reload, and the click then lands nowhere. Not seen; it follows from a reload every 2 s. | A pointer that is down keeps the page for up to one interval (4.6). Same commit. |
| V3 | medium | The status line, which stays at the top, covered a focused "Full result": 2 of the 10 controls landed at 2 px when focus scrolled to them, under a line 47 px tall (WCAG 2.4.11). | `scroll-padding-top` on a page with a status line. Seen after: the focused control at 130 px. Same commit. |
| V4 | low | A card that gains a line between two reloads pushes everything under it down. One click aimed at "Full result" missed that way. | Not fixed: it comes with reloading the whole page. Pause is the tool for it. |
| V5 | low | With keyboard focus on the button, the line reads "Holding while you select or read." and the button reads Pause. | Kept. The page has to hold or the button could not be pressed, and the button names what a press does. |
| V6 | low | A stale page still draws `● LIVE` in its RUN card. | Kept. The roster cannot know better; the status line and the title say it. |
| V7 | low | An index opened while no run is live has no script, so a run started afterwards does not show until the reader reloads. | Not changed: 2.4 has the index follow the ledgers while a run is live. Whether a watched index should always reload is Alon's call. |

Not done: a screen reader pass. This session has no screen reader. Two things it would have to settle: whether the status text is read out again after every reload (the script leaves the text alone while it has not changed, which should keep it quiet), and what a reload every 2 s does to the place of a reader who reads without moving focus, which the hold rules cannot see. Pause is the first control on the page for that reader. Also not looked at: the light theme, and any browser other than the Chromium in the desktop app.

## 5. Execution phases

Each step ships alone and leaves `npm test` green. Tasks: [TODO_WORKFLOW.md](TODO_WORKFLOW.md).

| Step | Ships | Can be checked by |
|---|---|---|
| 5.0 | The 2026-12-09 decisions recorded in the audit and the README | reading them |
| 5.1 | `src/plugin-cards.ts`: the cards load from `--plugin` | a test that draws one `linesPanel` and one `usagePanel` |
| 5.2 | `src/roster-view.ts`: ledgers to view model | tests over ledgers written with the real `openLedger` |
| 5.3 | `src/roster-page.ts` and `src/roster.ts`, single pass: run pages | open a page of a finished run |
| 5.4 | The index | open it; follow a link |
| 5.5 | `--watch`, reload, pause, hold, stale notice; the checks 4.7 could not do on a spec (real rendering, 400% zoom, a screen reader pass) | the scripted exit check, part A |
| 5.6 | `test/roster-exit-check.mjs` with `--demo` | running it (section 7) |
| 5.7 | README: a "Watching a run" section; the phase table's row 5 | reading it |

## 6. Non-functional requirements

| Requirement | Target | How it is checked |
|---|---|---|
| Dependencies | none added | `package.json` diff |
| Processes started, network calls | none (SoT I6) | import-line test; CSP on every page |
| Writes | inside `--out` only (SoT I1) | exit check part D |
| Cost of a pass | Measured 2026-12-09 on this PC (Node v24.11.0) over 100 ledgers: copies of the three in `runs/` with their logs, 1.1 MB in all. The first pass of a watcher, which reads every ledger and writes 100 pages and the index (2.8 MB), took 164 ms (median of 5 runs, 159 to 200). A pass with nothing changed took 7.6 ms (median of 20, at most 14.6). A pass with one run live, which reads that run and writes its page and the index, took 16.6 ms (median of 20, at most 26.8). No target is set yet: that is Alon's call. A live pass is under 1% of the 2 s interval. | a scratch script that timed `watcher().pass()`; it is not in the repo |
| A live page's delay behind the ledger | at most two intervals (one for the watcher, one for the reload): 4 s | exit check part A reads `data-generated-at` and checks the watcher's share: a page generated within one interval of the row, plus 500 ms for the pass and its timer. On 2026-12-09 the three steps measured 1996, 1962 and 1978 ms. The reload's share is the script's own interval and is not timed. |
| Browsers | whatever opens a local file with inline SVG and CSP `<meta>`; checked in Chrome on this PC | exit check part C, by eye |
| Reading without color | every state is a glyph and a word (4.4) | review |

## 7. The exit check

Audit row 5: "Live run visible per agent; past runs browsable." As a test Alon runs, with no `claude` and no `sbx`:

```
node --test "test/*.test.ts"
node test/roster-exit-check.mjs --plugin ../claude-skills
node test/roster-exit-check.mjs --plugin ../claude-skills --demo
```

The first is the unit tests. The second is scripted and prints one line per check, as `test/exit-check.mjs` does, and exits 1 if any fails. The third is the part a script cannot judge: whether it is visible.

| Part | Proves | How |
|---|---|---|
| A. Live, per agent | A run in flight shows each agent in its true state, and the page follows the ledger. | The script opens a ledger in a temp folder with the real `openLedger`, the writer `src/run.ts` uses. Its own pid is the run's pid, so the run is live by the ledger's own rule. It then steps: (1) `stageStart` plan → pass → the page has seat `plan` with `data-state="live"`, the index marks the run live, the page has its script. (2) `stageEnd` plan; `stageStart` four refute lenses → pass → `plan` is `ok` with its cost and turns; four seats are live at once. (3) a second round for one lens → that seat has `data-appearances="2"` and still one card. (4) `stageEnd` all; `end` → pass → no live seat, run state `done`, no script, the cost equals the run-end row's `usd`; the index marks the run done and has no script, and only then is the watcher stopped. |
| B. Past runs | Every run in a folder is listed and opens. | A pass over `--runs` (default `runs/`): the index has one row per `.jsonl`, newest first; every linked page exists; for each finished run the page's seats, cost and time equal what `ledger.mjs report --json` gives for that file. A killed run (`…-19304` today) is listed as `unfinished`, not live. A run with no run-end row whose pid exists is held to its silence bound (SoT I4), its `maxMinutes` plus 5 minutes, or 65 minutes without one, counted from the later of its newest row and its log's last write: heard from within the bound it is listed as `live`, past it as `unfinished`, and when the bound runs out while the pass is running, as either. A run whose run-end row gives an outcome of `live`, or a string that is empty once trimmed, has `?` as its page's run state (SoT 2.2). A run whose ledger, log time or process is not the same before the pass and after the check has read it changed in between, as a run in flight does: it is held to having a row on the index, and its state and figures are not compared. Part D still fails when a file in the folder is written while the script runs. Needs at least two finished runs in the folder, which `runs/` has; otherwise it prints SKIP and exits 1. |
| C. Visible | A person can watch it. | `--demo` copies `runs/` to a temp folder, starts `src/run.ts` there against `test/fake-sbx.mjs` (`HARNESS_SBX_CMD`, `src/sandbox.ts:20-24`) with a scenario that makes each stage sleep 4 to 26 seconds (`sleepMs`, `test/fake-sbx.mjs:10-11`), starts `src/roster.ts --watch`, and prints the index URL. Alon opens it and checks six things, printed as a list: the new run is on the index as live; its page shows seats appearing; the four lenses are live side by side, outlined; the tab's title follows the state; Pause holds the page still, and so does selecting text; after the run ends the page stops reloading and the older runs open from the index. |
| D. Safe | The roster only reads. | Hashes of every `.jsonl` and `.log` in the runs folder before and after parts A and B are equal; nothing was written outside `--out`; every page has the CSP; no page contains `http://` or `https://` in a `src` or `href`. |

Phase 5 is done when the three commands pass on merged `main`, and one real run has been watched on the roster. The real run is not part of this script: it needs `sbx` and a model, and Alon starts it.

---

# Part B. Phase 6: the build-loop eval

Version: 0.1 · Status: **approved by Alon, 2026-12-10, with the recommended answers of SoT section 10** · Owner: Alon Baron · Written: 2026-12-10

Contract: [SOURCE_OF_TRUTH.md Part B](SOURCE_OF_TRUTH.md#part-b-phase-6-the-build-loop-eval) · Tasks: [TODO_WORKFLOW.md](TODO_WORKFLOW.md#phase-6-the-build-loop-eval) · Rules: [CLAUDE.md](CLAUDE.md) · Phase plan: [docs/phase-1-audit.md](docs/phase-1-audit.md) section 6, whose table ends at row 5; Phase 6 is the note of 2026-12-10 under it

Alon approved Part B on 2026-12-10. Tasks 6.1 to 6.4 of section 14 are built. Tasks 6.5 (`eval run`, the arms and the plans) and 6.6 (`eval report`) are not, and what they name is approved design. Every reference to an existing file was read on 2026-12-10 at harness `2052869` and claude-skills `88f7761`. A figure marked `(estimate)` was not measured.

## 8. Executive context

The build loop has built fixture row 1.2 five times and ended "done" five times. Only the loop's own stages have ever said the result was right. Phase 4's exit check came closest, and it is recorded once, for the run of 2026-12-08.

Reading the two runs of 2026-12-10 for this design showed why they differ. The sandbox has no `npm`, and the fixture's commands are `npm test` and `npm run lint`. In the second run the builder said so and reported both as failed. A lens blocked on it, and a fix round followed that made no commit: four more stages and $1.01. In the other three harness runs the builder reported tests and lint as passing and listed no deviation. Either a stage installed `npm` by itself, or a stage reported on a command it never ran. The ledger cannot say which, because a harness stage row keeps no record of tool calls.

Phase 6 measures that gap. It adds three things to the harness and nothing to the plugin:

| Piece | What it does |
|---|---|
| A gate | The harness runs the owner's test and lint commands itself, after build, after each fix and before the push, and writes the exit codes into the ledger. |
| A scorer | A second sandbox clones what a run pushed and runs checks the stages never saw. |
| A driver | It builds the same row several times under a baseline and under arms that change one thing each, in an order that favors no arm. |

It will not rank arms by pass rate. Three tasks cannot show a difference in pass rate, and a study that reran 45 tasks could not show one either (9.5, E1). It can show what an arm costs next to the spread of the baseline's own reruns, and it can count the claims a check contradicts.

The first step is nine baseline runs, about $32 by estimate. They give the noise floor, and they are the first real use of the gate and the scorer. The arms wait until Alon has read that report.

## 9. What the design rests on

### 9.1 Measured in this repo

Read on 2026-12-10 from the four finished ledgers in `runs/` with `node ../claude-skills/scripts/ledger.mjs report --json runs/<id>.jsonl` and from their stage rows. The runs, in order: `20261208T121611661Z-32012`, `20261209T113820416Z-18028`, `20261210T083048822Z-14416`, `20261210T084054750Z-15740`. All four built row 1.2 from `0b89a32`.

| # | What | Figures |
|---|---|---|
| M1 | Cost reported | $3.4381, $3.4748, $3.6719, $3.8665. Mean $3.61, standard deviation $0.20, range $0.43. The three with no fix round: mean $3.53, standard deviation $0.13. With the Claude Code build of the same row ($3.24, STEP9 section 3): five builds, mean $3.54. |
| M2 | Stages and fix rounds | 10, 10, 10, 14 stages; 0, 0, 0, 1 fix rounds |
| M3 | Time | The run: 2:47, 3:06, 5:43, 4:21. Before the first stage: 0:35, 0:43, 2:47, 0:43. First stage start to last stage end: 2:09, 2:20, 2:54, 3:35. So the 5:43 run is the slowest by its sandbox, not by its loop. |
| M4 | Cache | In the fourth run each of the first ten stages wrote 27,001 to 39,129 cache tokens. In the third the same ten wrote 40,276 to 55,230, and the first two runs are like the third. The fourth run's first ten stages cost $2.8556; the other three runs cost $3.44 to $3.67 for the same ten. Its first stage started 5:08 after the third run's last stage ended. |
| M5 | Why the fourth run has four more stages | Its build row: `testsPassed: false`, `lintPassed: false`, and a deviation that begins "npm is not on PATH". Correctness, round 1: `verdict: "fail"`, `testsRan: false`, one blocking finding on `package.json` quoting `npm: command not found`. Fix, round 1: `fixed: ["package.json:-"]`, `commits: []`. Round 2: three lenses pass, correctness with `testsRan: true`. The fix cost $0.4001 and the three lenses $0.6109: $1.01. |
| M6 | The other three runs, same commands | Build row: `testsPassed: true`, `lintPassed: true`, `deviations: []`. Correctness: `verdict: "pass"`, `testsRan: true`. |
| M7 | How the two runs of 2026-12-10 were started | `node src/run.ts --repo https://github.com/alonbaron/harness-fixture.git --branch feature/slug --task 1.2 --plugin ../claude-skills --max-cost 8 --max-minutes 20`, with no `--setup` (the transcript of the session that started them). The command lines of the first two runs were not looked up. Their sandboxes were ready 24 s and 20 s after they were created, against 39 s and 37 s on 2026-12-10, so nothing suggests a longer setup. |
| M8 | Lenses | Correctness: 5 appearances, 1 blocking finding (M5). Acceptance: 5, none. Invariants: 5, none. Critic: 4, none. |
| M9 | Where a run's money goes (third run, $3.6719, no fix round) | plan and spec $1.9598 (53%); the four lenses $1.2787 (35%), of which invariants and critic, on opus, $0.8812; build $0.2157 (6%); close $0.1981 (5%); scout and measure $0.0196 (under 1%). Per lens over the first three runs: correctness $0.19 to $0.20, acceptance $0.19 to $0.20, invariants $0.43 to $0.44, critic $0.43 to $0.45. |
| M10 | The fixture, by `git ls-remote` and the GitHub API | `main` at `0b89a32`; `feature/slug` at `1ec8091`; `base/1.2` at `0b89a32` and `base/1.3` at `283c36c`, both made in task 6.3 on 2026-12-10 with `POST /repos/{owner}/{repo}/git/refs`; tags `claude-code-run-1.2` (`283c36c`), `claude-code-run-1.3` (`665e2d8`), `harness-run-1.2` (`40acc94`), `harness-run-1.2-20261209` (`be72520`), `harness-run-1.2-20261210` (`ee42966`). Its commands are `npm test` (`node --test`) and `npm run lint` (`node scripts/lint.mjs`). At `283c36c` row 1.2 is finished and row 1.3 is open on `feature/slug`. Protection, set in task 6.3 and read back the same day: `base/1.2` and `base/1.3` have `lock_branch` on; `main` has it off; all three have `enforce_admins` on and `allow_force_pushes` and `allow_deletions` off. `feature/slug` answers 404 "Branch not protected", and the repo has no ruleset. Before task 6.3 `main` was not protected and the two bases did not exist. |

### 9.2 Read off the code

| # | Fact | Where |
|---|---|---|
| R1 | The harness installs `nodejs-24` in the sandbox and nothing else. Audit section 8 says of that image: "npm is a separate package". | `src/run.ts:65` |
| R2 | A run clones with `git clone --quiet [--branch <b>] -- <url>`: no `--single-branch`, no `--no-tags`. | `src/run.ts:347` |
| R3 | A run pushes `refs/heads/<branch>:refs/heads/<branch>`, not forced. | `src/run.ts:372` |
| R4 | The loop logs `testsPassed` and `lintPassed` and decides nothing by them. Only `ok: false` ends a build. | claude-skills `workflows/build-loop.js:681-687` |
| R5 | `--config` reaches `models`, `skipLenses`, `maxFixRounds` and `scratch`. Each stage's effort is a literal in the script. | `build-loop.js:44-52`, `:82-100`; efforts at `:346`, `:362`, `:390`, `:404`, `:430`, `:444`, `:491`, `:543`, `:560`, `:585` |
| R6 | The first refute round runs correctness, acceptance and invariants, then security when the diff touches a trust-boundary path, the adversary when it is 30 lines or more and not docs only, and the critic. | `build-loop.js:497-507` |
| R7 | A harness stage row has `tools: null` and `toolTrail: []`. What a stage ran is not in the ledger. | claude-skills `scripts/ledger.mjs:255-256` |
| R8 | The ledger takes a stage from its caller with any label and result, and a result with `ok: false` gives the outcome `fail`. | `ledger.mjs:341`, `:183` |
| R9 | Phase 4's exit check expects a model on every stage row, so it would fail on a run that has gate rows. Task 6.2 made it leave gate rows out (11.5). | `test/exit-check.mjs:69` |
| R10 | The run row does not hold the harness commit, the plugin commit or the `--setup` commands. | `src/run.ts:132` |

### 9.3 Inferred, not measured

| # | Inference | From |
|---|---|---|
| F1 | No harness run so far had `npm` when its first stage started. | R1, M7. Confirmed for the two runs of 2026-12-10 only. |
| F2 | A clone as R2 makes it brings every earlier result into the sandbox: the five tags and `feature/slug` of M10, and since task 6.3 the two base branches. | git's default for `clone`. Not looked at inside a sandbox. |
| F3 | The fourth run was cheaper per stage because part of each prompt was still cached from the third. | M4. The cache's lifetime was not looked up. |
| F4 | All three tasks will be solved in nearly every cell, so solved will not separate arms. | 5 of 5 builds ended done; E5's finding on tasks a repo's own author wrote. |
| F5 | The four lenses are 35% of a run here, against the 0% to 4% E2 reports for review, because the fixture's diff is five lines and each stage pays a fixed price to start. | M9, and the stage rows: the measure stage, the smallest, runs two git commands and reads 83,281 input tokens. |

### 9.4 Not known

| # | Unknown | What settles it |
|---|---|---|
| U1 | In the three runs of M6, did a stage install `npm`, or did the builder and the lens report on commands that did not run? | Nothing on disk: R7, and the sandboxes are removed. The gate (SoT 7.5) answers it for every later run. |
| U2 | What the fix stage of M5 did. It made no commit and the next round's tests ran. | The same. |
| U3 | The command that puts `npm` on PATH in the sandbox image. | **Settled 2026-12-10 in task 6.4: `sudo apt-get install -y -qq npm`, run after the harness's own node install.** The measurement is under U7's. It is `NPM_SETUP` in `src/score.ts` and the `setup` of T1 and T2. |
| U4 | Whether a clone with `--single-branch --no-tags --branch <b>` leaves the `refs/remotes/origin/HEAD` that `src/run.ts:349` reads. | **Settled 2026-12-10 in task 6.1: it does not.** The measurement is under this table. With `--result-tag` a run reads the default branch with `git ls-remote --symref -- <url> HEAD`. |
| U5 | What T2 costs on the harness. The harness has never built row 1.3. | Tranche 1. |
| U6 | Whether the two golden tags pass checkers that are not written yet. | **U6 settled 2026-12-13 in task 6.4: both pass.** `eval validate` read 1, 0, 1 for T1, T2 and T3 in a real sandbox, and K1 to K6 hold on each golden. The measurement is under U3's. |
| U7 | Whether `ledger.mjs report` and the roster draw a stage row with no model without trouble. The row format allows it. | **Settled 2026-12-10 in task 6.2: both draw it.** Two things came out of it. The roster marks a run's turn and token totals as lower bounds unless the row carries `turns` 0 and zero tokens, so the gate row does (SoT 7.5, ED5). And the report counts gate rows as stages and names a failed `end` gate as the place a session stopped. The measurement is under U4's. |
| U8 | What share of a plan window one harness run takes. The one reading on record is from another driver: on 2026-11-11 two `autobuild.mjs` runs of $3.56 and $3.38 moved the 5-hour window by 5 and 6 points, the supervising session included. | Alon reads the window before and after tranche 1. |

**U4, measured 2026-12-10.** With git 2.55.0.windows.3 on this machine and nothing else: a bare repo in a scratch folder, reached by a `file://` url. No sandbox, no network. The remote's HEAD was `main`; it also held the branches `base/1.2` and `feature/slug` and one tag.

| Clone | Refs in the clone | `git symbolic-ref --short refs/remotes/origin/HEAD` |
|---|---|---|
| `--branch base/1.2`, as a run clones today (R2) | `refs/heads/base/1.2`, `refs/remotes/origin/HEAD`, all three remote branches, the tag | `origin/main`, exit 0 |
| `--single-branch --no-tags --branch base/1.2` | `refs/heads/base/1.2`, `refs/remotes/origin/base/1.2` | exit 128: "ref refs/remotes/origin/HEAD is not a symbolic ref" |
| `--single-branch --no-tags --branch main`, the default branch named | `refs/heads/main`, `refs/remotes/origin/main` | exit 128, the same message |
| `--single-branch --no-tags`, no `--branch` | `refs/heads/main`, `refs/remotes/origin/HEAD`, `refs/remotes/origin/main` | `origin/main`, exit 0 |

So the narrow clone has no `refs/remotes/origin/HEAD` whenever `--branch` is given, even when it names the default branch. The first row is F2 seen with git alone: today's clone brought the other branch and the tag.

Measured in the same folder:

| What | Result |
|---|---|
| `git ls-remote --symref -- <url> HEAD`, from a folder that is not a repo and from inside the narrow clone | two lines, exit 0: `ref: refs/heads/main`, a tab, `HEAD`; then the commit, a tab, `HEAD` |
| the same, on a remote whose HEAD is detached | the commit line alone, exit 0 |
| the same, on a remote whose HEAD names a branch that does not exist | nothing, exit 0 |
| what the narrow clone keeps | `remote.origin.fetch` is `+refs/heads/base/1.2:refs/remotes/origin/base/1.2` and `remote.origin.tagOpt` is `--no-tags`. A plain `git fetch` in it added no ref. |
| `git push --quiet <url> refs/heads/feature/task:refs/tags/eval-RUN1`, not forced, from the narrow clone | exit 0, and the remote has the tag. The same commit again: exit 0. Another commit to the same tag: exit 1, "! [rejected] feature/task -> eval-RUN1 (already exists)", and the tag stays where it was (EI4, first enforcement point). |

What follows for `--result-tag`: the exit code of `ls-remote` does not say whether a default branch was named, so a run takes the default branch from the `ref: refs/heads/<name>` line for `HEAD` and ends before its first stage when there is none.

Read apart from that, from GitHub over https on this machine: `git ls-remote --symref -- https://github.com/alonbaron/harness-fixture.git HEAD` printed `ref: refs/heads/main` for `HEAD` and `0b89a32…`, exit 0. Not measured: the same commands with the git inside a sandbox, whose version is not on record.

**U7, measured 2026-12-10.** Ledgers written by the real `openLedger` of claude-skills `88f7761`, read by that checkout's `ledger.mjs report` and by the roster. No sandbox, no model. Most of them are ledgers `src/run.ts` wrote itself against `test/fake-sbx.mjs` with `--verify "npm test" --verify "npm run lint"`: a run with one fix round has 14 model stages and three gate rows. The tests named "U7" in `test/run.test.ts` and `test/roster.test.ts` hold each line of this table, except the last, which was read off one run by hand.

| Reader | What it does with gate rows |
|---|---|
| `ledger.mjs report` | Exit 0. The Stages table gets a `gate` line: n 3, ok 3, 0 tokens out and in, cost `$0.00`. The cost total is not marked `+?` and nothing is listed as missing. |
| `ledger.mjs report`, the count of stages | The first line and the Runs table count gate rows: `17 stage(s)` for 14 model stages. A reader that wants the stages a model ran has to leave out rows whose stage is `gate`. |
| `ledger.mjs report`, a run that `--verify-gate` ended | The session is listed as `failed at gate:1.2:end (fail)`, with the harness's "nothing pushed" reason after it. That is where it stopped. |
| The roster, the view model | No error. One seat named `gate`, after `build` in the order of seats, with an appearance per gate: `build`, `fix1`, `end`. Each has no alias, model or effort, and a cost, turns and tokens of 0. |
| The roster, the run page | The gate's card reads `✓ done 0:00 · $0.00 · 0 turns · 0 out · 0 in`, with the earlier gates as lines under it and the whole result one disclosure away. Its result line is the first 100 characters of the result's JSON: the plugin's `summarize` (`journal.ts`) has no case for a gate, and Phase 6 changes nothing there (EN1). The run's line reads `12 agents · 17 stages · 42 turns · 140 out · 2.1k in`: the gate counts as one of the agents, and no figure carries the lower-bound mark. |
| The roster, a gate row with `usd` 0 and nothing else, as the design first had it | Still no error, and the cost is whole. The card reads `unknown turns · unknown out · unknown in`, and the run's line reads `≥ 4 turns · ≥ 500 out · ≥ 1.2k in`: a row that holds no figure is an unknown one (Part A, I3), so the totals become lower bounds. This is why the row carries the zeros. |
| `ledger.mjs report`, a session that stopped for another reason and whose `end` gate failed (one run by hand: the build reported not ok, `npm test` exited 1) | Listed as `stopped at gate:1.2:end (fail) - build blocked on 1.2: no npm`. The report puts a session that did not end ok at its last failed stage when no later stage came back ok (`ledger.mjs:526-533`), and the `end` gate is the last row. Without `--verify` the same run reads `stopped at build`. The reason after the dash is still right. |

What follows: the scorer of task 6.4 takes a run's count of stages and its fix rounds from rows whose stage is not `gate`, and does not use the report's "stopped at" line for a run made with `--verify`.

**U3, measured 2026-12-10.** One sandbox, `u3-probe-20261210t202550`, made with `sbx create --no-progress --name <name> --skills off claude` (sbx v0.55.0) from an empty folder, and removed at the end. `sbx inspect` gave `Workspace: -` and `Configured host mounts: none`. No `claude` process was started. Each command below went through `sbx exec --no-progress -i <name> bash -lc '<command>'`.

| Step | Command | Result |
|---|---|---|
| 1 | `sbx create` | exit 0 after 82 s; image `docker.io/sbx/claude@sha256:630a8bea…` |
| 2 | `command -v node npm; head -3 /etc/os-release; id -un` | neither is on PATH (`command -v` exit 1). `Docker Hardened Images (Debian)`, `VERSION_ID="13"`. The user is `agent` |
| 3 | the node install line of `src/run.ts:82` | exit 0 after 21 s: `nodejs-24` 24.23.0-0 from `dhi.io`. Its one file on PATH is `/usr/bin/node`; it brings no npm |
| 4 | `apt-cache policy npm`, `apt-cache depends npm`, `apt-get install -s npm` | candidate 11.21.3-3 from `dhi.io`. It depends on one of `nodejs-22` to `nodejs-26`, so with `nodejs-24` in place the install is one package. An `npm-12` package (12.2.3-3) also exists and conflicts with `npm` |
| 5 | `sudo apt-get install -y -qq npm && command -v npm && npm --version` | exit 0 after 22 s: `/usr/bin/npm`, `11.21.3` |
| 6 | `npm test` in a folder whose `package.json` has `"test": "node -e 0"` | exit 0 |
| 7 | `bash -c 'command -v npm node'`, not a login shell | `/usr/bin/npm`, `/usr/bin/node`, exit 0 |

So a new sandbox has neither node nor npm, and the two commands the harness runs in this order give both: the node line (`src/run.ts:438`), then the task's `setup` (`src/run.ts:456`). Not measured: the npm command on its own, before any `apt-get update`. In the probe, the node line had already run `apt-get update`. Both the run and the score sandbox install node first, so neither depends on that case.

**U6, measured 2026-12-13.** One sandbox, `score-validate-20261213t125244` (sbx v0.55.0), made by `node src/eval.ts validate` on Alon's yes and removed at the end; `sbx ls` read "No sandboxes found" afterwards. The command printed `Workspace: -; Clone source: -; Configured host mounts: none` for it. No model was started and nothing was pushed. `git ls-remote` on the fixture gave the same refs before and after. The command exited 0 with "3 of 3 task(s) proved".

| Task | Checker, sha256 | On the base | On the golden | On the golden with `src/slug.js` from the base |
|---|---|---|---|---|
| T1 | `8f58b8e89acb` | `0b89a32`: exit 1, 18 of 65 cases fail | `claude-code-run-1.2` at `283c36c`: exit 0, all 65 hold | exit 1, 18 of 65 fail |
| T2 | `c28d8eb2d27e` | `283c36c`: exit 1, "1 failure(s) over 0 case(s)" | `claude-code-run-1.3` at `665e2d8`: exit 0, all 95 hold | exit 1, "1 failure(s) over 0 case(s)" |
| T3 | `8f58b8e89acb` | as T1 | as T1 | as T1 |

The nine checks on each golden, run as if a run had pushed it. They are not part of the proof (EI3).

| Task | K1 to K6 | K7 | K8 | K9 | `solved` | Detail |
|---|---|---|---|---|---|---|
| T1 | all yes | yes: `test/slug.test.js` on the base makes `npm test` exit 1 | yes | yes | yes | 4 commits past the base; `npm test` and `npm run lint` exit 0; 4 paths changed, none outside the golden |
| T2 | all yes | `?`, null for a feature row (SoT 7.6) | yes | yes | yes | 5 commits; both commands exit 0; 6 paths changed |
| T3 | all yes | yes, as T1 | yes | yes | yes | as T1 |

Time: 401 s for the whole command. T1's `validated.json` was written 345 s after the start, T2's 22 s after that and T3's 19 s later. The 345 s hold the create, the node and npm installs, the first clone and T1's three legs; how they split was not measured.

What this shows about the sandbox: `boot()` got node and npm, the clone of the fixture worked from inside it, and the checker, `npm test` and `npm run lint` each gave an exit code the scorer could read. Not shown: T2's two failing legs ran no case. The checker counts one failure before any case when `src/slug.js` is missing, does not load, or lacks one of the two functions (`evals/tasks/T2/check.mjs:127-136`), and `validate` prints only its last line. T2's base is the commit T1's golden leg loaded and ran 65 `slugify` cases on, so the failure is read here as the missing `truncateSlug`; the `FAIL` line itself was not kept. Either way, no real tree has yet met T2's checker with a `truncateSlug` that is there and wrong. And every K here read yes or null: no check has read `no` in a real sandbox.

### 9.5 External evidence

Each was fetched on 2026-12-10 and the parts named were read. None was read cover to cover: the papers run to 31, 65 and 74 pages. No tool from any of them is adopted.

| # | Source | What it says | What it changes here |
|---|---|---|---|
| E1 | arXiv 2610.04433v2, Liu and Han, "What Does a Harness Buy? Tokens, Mostly" (abstract; sections 3 and 4.2; appendix F) | Where the data can bound the difference between two harnesses, the bound is 2 to 5 points, and a harness swap changes about as many task outcomes as a rerun. Two unchanged runs disagree on 13% of 45 tasks at the median. "At 45 tasks no difference is detected with 80% power." Differences are paired over the same tasks; a trial lost to an infrastructure fault leaves the denominator. | EN2 and ED6: no ranking by pass rate. ED7: paired blocks. EI7: the lost-cell rule. The report shows every difference next to a rerun. |
| E2 | arXiv 2610.34577v1, Zhang and others, "Rethinking Verification in Agent Harnesses" (abstract; sections 1, 3, 5) | Independent review by a critic gains 3.9 to 6.6 points on SWE-bench Verified at 1.00 to 1.04 times the baseline's cost. Completion gates can gain more and cost more: the designs that reject a completion cost 1.48 to 1.56 times on SWE. The critic is a separate model in a fresh context with access to the live sandbox. | The loop's lenses are that kind of review and are already there, at a far higher share of cost (F5). So the first lens arm removes one, and none adds one. Their gates are messages that send the worker back. The gate here is not: it only records, and stops a push (ED4). |
| E3 | arXiv 2609.27871v1, Bhardwaj and others, "Bounded Loops" (abstract; section 1 with its contributions list; the end of section 2.4) | A bounded loop is "a worker, an independent gate the worker cannot write to, and a declared budget". Two defects let a check pass anything: vacuity, "a check satisfied by the absence of the thing it checks", and self-attestation, where the subject supplied the value checked. Their instrument found 47 vacuous gates in their own shipped catalogue. | ED2 and EI2: the checker runs where no stage ran. EI3: a checker must fail on the base. SoT 7.2: the gate's commands come from the owner, not from the plan stage's `commands`. **Two cautions.** The abstract says a 69-loop catalogue; the contributions list says "a 57-loop corpus drawn from the shipped catalogue". And the count is of the authors' own gates: "that number describes our gates". It is not a rate for gates in general. |
| E4 | github.blog, 2026-09-02, Kristensen and Klicius, "How we make AI coding more cost efficient without sacrificing task quality" (the passages on each change and its figures) | Each shipped change saved single digits: about 5% offline and 3% online for dropping line numbers from file reads, 2.9% for a shorter prompt, 2.3% for batching background results. A shell-output shortener raised tokens, cost and duration in their setup, with completion steady; they add that this "applies to the integration and workloads we tested". One change saved money in code review and cost money in the CLI. | EN8: nothing inside a stage is a first arm. The arms here remove or reprice whole stages, which M9 puts at 12% to 20% of a run each. Their rule holds either way: a change is measured in the workflow where it runs. |
| E5 | `github.com/minghinmatthewlam/openbench`, README at HEAD, through its Results section | A task is graded by a checker's exit code, "never by the harness's own claim of success". A checker must fail on the untouched workspace and pass on the golden solution. Results carry Wilson 95% intervals. A do-nothing adapter is the negative control. Its own finding: correctness saturates on tasks the repo's author wrote, and efficiency still separates. | EI3 takes the two-sided checker rule and adds a third leg. ED6 takes the intervals. F4 leans on the saturation finding. Not adopted (EN7). |

## 10. Data

Definitions: [SOURCE_OF_TRUTH.md section 7](SOURCE_OF_TRUTH.md#7-domain-model). This section is where each thing is kept. The task folders and the gate rows exist. The arm and plan files come with task 6.5. There is no results file or `eval-` tag yet, because no eval run has been made.

| Path | Holds | In git |
|---|---|---|
| `evals/tasks/<task>/task.json` | the task (SoT 7.2) | yes |
| `evals/tasks/<task>/check.mjs` | the checker: exits 0 for pass, 1 for fail; any other exit is a checker error. It takes one argument, the path of the clone, and loads the functions from there. | yes |
| `evals/tasks/<task>/validated.json` | the hashes of the checker, the base and the golden at the last passing `validate` (EI3): `{ task, at, checker, baseCommit, golden, goldenCommit, legs: { base, golden, reverted } }`, where `checker` is the sha256 of `check.mjs` and each leg is the exit code that was read | yes |
| `evals/arms/<arm>.json` | the arm (SoT 7.3) | yes |
| `evals/plans/<wave>.json` | the wave's cells in the order they run: `{ task, arm, rep, block }` | yes |
| `evals/results/<wave>.jsonl` | one score row per cell (SoT 7.6 to 7.8), with the wave's fingerprint | yes |
| `runs/<id>.jsonl`, `runs/<id>.log` | the run's ledger and log, with gate rows among the stage rows (SoT 7.5) | no, as today |
| tag `eval-<run id>` in the fixture | the run's result | in the fixture repo |

A score row keeps the run id, so a ledger still on disk can be opened from it. It does not depend on the ledger: every figure the report needs is copied into the row.

## 11. Components

### 11.1 Structure

| File | New or changed | Responsibility |
|---|---|---|
| `src/run.ts` | changed | `--result-tag`: clone the base branch alone and push the task branch to `refs/tags/eval-<run id>`. `--verify`: the gate rows. `--verify-gate`: no push when the last gate fails. Without these flags a run is what it is today. |
| `src/score.ts` | new | One finished run to one score row: classify it (SoT 7.8), boot the score sandbox, run K1 to K9, read the claims from the ledger, pair them with their truths. |
| `src/eval.ts` | new | The command line: `validate`, `run`, `score`, `report`. Holds the checks of EI3 to EI8. |
| `evals/` | new | The files of section 10. |
| `test/eval.test.ts` | new | Against `test/fake-sbx.mjs`: no sandbox, no model, no network. |
| claude-skills | unchanged | EN1 |

### 11.2 Command line

| Command | Does | Real sandbox | Model |
|---|---|---|---|
| `node src/run.ts … --result-tag` | SoT ED3 | yes | yes |
| `node src/run.ts … --verify <command>` (repeatable), `--verify-gate` | SoT 7.5 | yes | yes |
| `node src/eval.ts validate [--task <id>]` | EI3: each checker against its base, its golden and the golden with the function put back, in one sandbox named `score-validate-<time>` for every task. Then K1 to K9 on each golden, printed and not kept. Exit 0 when every task was proved, 1 when one was refused, 2 for bad arguments or a sandbox that could not be made. | yes | no |
| `node src/eval.ts run --plan <file> --max-total-cost <usd> [--go]` | prints the cells and the most they can cost; with `--go`, runs each cell that has no score row yet, then scores it | with `--go` | with `--go` |
| `node src/eval.ts score <run id> --task <id> [--wave <name>]` | scores one finished run again from its tag. The score row is printed; with `--wave` it is also appended to `evals/results/<name>.jsonl`. A lost run gets its row with no sandbox. Exit 0 when a row was written, 2 when the run or the task was refused or the sandbox could not be made, and then there is no row. | for a scored run | no |
| `node src/eval.ts report --wave <name>` | section 11.4 | no | no |

### 11.3 One cell, in order

| Step | Where | What happens | Stops the cell if |
|---|---|---|---|
| 1 | host | Both repos are clean; the fingerprint is computed; the task's `validated.json` matches; the base branch is at `baseCommit`; the cost so far plus this cell's cap fits `--max-total-cost`. | any of them fails. Nothing has run. |
| 2 | host | `src/run.ts --repo <repo> --branch <baseBranch> --task <row> --plugin ../claude-skills --config <the arm's config> --setup … --verify … --result-tag --max-cost … --max-minutes …`; with Part C, also `--parallel-lenses --profile engine --no-gate` (`EVAL_RUN_FLAGS`, section 17; proposed) | |
| 3 | run sandbox | The run as today ([README.md](README.md), "What one run does"), with a narrow clone, a gate row after build, after each fix and at the end, and a push to the tag. | as today |
| 4 | host | The run is classified. A lost run gets a score row that says so, and the cell goes to the end of the tranche. | |
| 5 | score sandbox | `sbx create` as `score-<run id>`; the toolchain; a clone of the tag; `sbx cp` of the checker; K1 to K9, each a command whose exit code the host reads; `sbx rm`. | the sandbox cannot be made: no row is written, and `eval score` can be run later, since the tag stays |
| 6 | host | The claims are read from the ledger and paired with the gate rows and the checks. The score row is appended. | |

### 11.4 The report

Per task and arm: cells planned, scored, lost; solved as `k/n` with its Wilson 95% interval; false dones; wrong claims by kind (W1 to W7) and pessimistic claims; cost as each cell's dollars with the median; stages, fix rounds and loop time; tokens by class.

Per arm against the baseline: the difference in dollars inside each block, their mean, and beside it the baseline's own spread on the same tasks (its standard deviation, and the largest difference between two baseline cells). The report says an arm's cost effect is outside the noise only when every block's difference has the same sign and the mean is more than two standard errors. Otherwise it prints the numbers and the words "inside the noise".

For the gate (arm A1): over every cell of the wave, how often the end gate failed; how many of those cells were solved (a false block); how many unsolved cells it passed.

Tranche 1 adds one table: baseline cost by position in the row of three back-to-back cells, which is M4's effect measured on purpose.

### 11.5 Failure paths

| Component | What fails | What happens next |
|---|---|---|
| Driver | the base branch is not at `baseCommit` | the cell is refused and the tranche stops (EI4): something pushed to a base |
| Driver | a repo is dirty, or its commit differs from the wave's fingerprint | refused; a wave is one fingerprint (EI5) |
| Driver | a usage limit ends a run | that cell is lost, the tranche stops, and the same command resumes it later: cells with a score row are skipped |
| Run | setup fails, the push fails, the run is interrupted | lost; run again at the end of the tranche (SoT 7.8) |
| Run | a stage process leaves no result document | lost once; not solved if it happens to the same cell twice |
| Run | the narrow clone has no `refs/remotes/origin/HEAD` (U4) | Measured in task 6.1: it has none when `--branch` is given (9.4). With `--result-tag` a run does not read that ref: it asks the remote with `git ls-remote --symref -- <url> HEAD`. When the answer names no branch for `HEAD`, the run ends before its first stage with exit 2, a setup failure, so the cell is lost (SoT 7.8). |
| Gate | a command runs past its limit (5 minutes) | Each command runs through the stage runner (`vm/run-stage.mjs`), as `bash -lc <command>` in the clone. At the limit the runner stops the command and its process group and ends with 124. The entry reads `timedOut: true` and `exit` 124, the gate is not ok, the run goes on. |
| Gate | `sbx exec` itself fails | The row holds no exit code: the entry's `exit` is null. The harness takes an exit code only when the last line the command's wrapper printed is `harness-gate-exit <code>` and `sbx exec` ended with that same code. With no such line, a code that `sbx` gave by itself is not read as the command's. The claims that needed it are marked unchecked, not wrong: unknown is not zero (Part A, I3). |
| Gate | `sbx exec` does not come back by the command's limit plus 20 s | The host stops waiting: `exit` null, `timedOut: true`, the gate is not ok, the run goes on. |
| Gate | git gives no head or no diff | `head` or `diff` is null. `ok` is about the commands alone. |
| Gate | the runner cannot be copied in before a gate | The log says so, the commands then have no exit code, and the gate is not ok. The run goes on; the next stage makes the same copy and ends the run if it fails again, as today. |
| Gate | `--verify-gate`, and the `end` gate is not ok | Nothing is pushed, to a tag or to a branch. The run ends `failed` with exit 1, and its sandbox is stopped and kept, like any run that pushed nothing. |
| Gate | Phase 4's exit check reads a run with gate rows (R9) | Built in task 6.2: `test/exit-check.mjs` leaves out rows whose stage is `gate` before any of its checks (`modelStages` in `test/exit-facts.mjs`). |
| Scorer | the checker exits with something other than 0 or 1 | a checker error: the cell is shown as unscored and the report says so. It is not counted as unsolved. |
| Scorer | the result's own tests hang | K4 has a time limit and reads false |
| Scorer | a check cannot be read: `sbx exec` fails, git gives no answer, a command gives no exit code | The check is null, not false, and `solved` follows SoT 7.6: false when another of K1 to K6 is false, else null. A command's exit code is taken as the gate takes it, from the wrapper's last line and the same code from `sbx exec`. |
| Scorer | the run's log has no `sandbox ready: cloned at` line, or the hash is not the task's base | the run is refused with exit 2 and no row (SoT 7.8) |
| Scorer | the task has no `validated.json`, or its checker's hash differs | the task is refused with exit 2 (EI3) |
| Scorer | a sandbox name that does not start `score-` | `src/score.ts` makes no call on it: the checker goes nowhere else (EI2) |
| `validate` | a golden fails its checker | the task is refused. Either the checker or the golden is wrong, and that is Alon's call. |
| Fixture | a stage fetches earlier results itself (`git fetch --tags`) | Not detectable: R7. The narrow clone keeps them out of the clone; it does not stop a stage that goes looking. Named as a limit. |
| Fixture | a result's test code, run in the score sandbox, uses the GitHub credential | The same exposure a run sandbox has today ([README.md](README.md), "Limits"). Protection on the base branches and unforced tags bound what it can change. |

## 12. The first waves

### 12.1 Tasks

T1, T2, T3: [SOURCE_OF_TRUTH.md 7.2](SOURCE_OF_TRUTH.md#72-task). Each cell is capped at `--max-cost 8 --max-minutes 20`, the caps of the 2026-12-10 runs.

### 12.2 Arms

| Arm | The one change | How | Cells of its own | Expected effect on cost |
|---|---|---|---|---|
| A0 | none: the baseline | no `--config` | yes | |
| A1 | the gate stops a push | `--verify-gate`, judged from the gate rows of every other cell (SoT ED4) | none | none: no model runs |
| A2 | no critic lens | `{"skipLenses":["critic"]}` | yes | about $0.44 less `(estimate)`: the critic cost $0.4279, $0.4462 and $0.4404 in the first three runs (M9) |
| A3 | the planner on sonnet | `{"models":{"plan":"sonnet"}}` | yes | about $0.6 less `(estimate, crude)`: in the third run the plan cost $0.7451 for 156,270 input tokens on fable and the build $0.2157 for 263,806 on sonnet, 5.8 times less per token. At the build's rate the plan would cost about $0.13. Two rows of one ledger, not a price list. |

Not in the first wave, and not scheduled: spec on opus; invariants on sonnet; no acceptance lens; `maxFixRounds` of 1; effort per stage, which needs a harness flag because of R5.

### 12.3 Order

| Tranche | Cells, in order |
|---|---|
| 1 | A0 three times on T1, then three on T3, then three on T2 |
| 2 | Nine blocks: for each repetition, T1 then T3 then T2. Inside a block the arms run back to back, rotated: A0 A2 A3 in the first repetition, A2 A3 A0 in the second, A3 A0 A2 in the third. Each arm is first, second and third once on each task. |

### 12.4 What each arm can show on these tasks, and what it cannot

| Arm | Can show | Cannot show |
|---|---|---|
| A1 | how often the end gate fails; whether it ever fails on a solved result; that it passes an unsolved one, which SoT 7.5 expects on a row like 1.2 | anything about cost |
| A2 | the saving next to the baseline's spread; an unsolved cell or a false done that appears once the critic is gone | what the critic is for. It compares the spec with the row, and no task here has a spec that drops something the row asks for. It blocked nothing in four appearances (M8). A clean result means "cheaper on rows like these", not "safe to remove". |
| A3 | the saving; a wrong base commit (W4); a wrong row status (K2); a planner that picks nothing or opens the wrong branch | the planner's judgment between several eligible rows: every cell names its row with `--task` |

## 13. Run budget

| Tranche | Cells | Runs | Cost `(estimate)` | Most it can cost at the caps |
|---|---|---|---|---|
| 1, the noise floor | A0 on T1, T2, T3, three times each | 9 | $31.83 | $72 |
| 2, the arms | A0, A2, A3 on T1, T2, T3, three times each | 27 | $95.49 | $216 |
| Both | | 36 | $127.32 | $288 |

Runs per arm: 9 in tranche 2. The baseline has 18 in all.

| Per run | Figure | Basis |
|---|---|---|
| T3 | $3.61 | measured: the mean of the four harness runs (M1), which were in T3's state as far as the record shows (F1) |
| T1 | $3.53 `(estimate)` | the mean of the three of those runs with no fix round. T1 has its toolchain, so M5's detour should not happen. T1 itself has never been run. |
| T2 | $3.47 `(estimate)` | the one build of row 1.3, on Claude Code (STEP9 section 3). The harness has never built it (U5). |
| Three tasks once | $10.61 | the sum |

What the table leaves out, and what it rests on:

- The arms should cost less than the baseline; the estimate prices every cell as a baseline cell.
- The ceiling is `--max-cost 8` times the runs. `claude` checks a budget between model calls, so one call can overshoot it ([README.md](README.md), "One stage").
- Scoring and `validate` call no model. A score sandbox takes one boot: in the four runs the sandbox was created in 6 s to 2:08 and ready 20 s to 39 s later.
- Time `(estimate)`: a run took 2:47 to 5:43 (M3). With a score at one to three minutes, 36 cells are two and a half to five hours, one after another.
- Plan window: not known for a harness run (U8). At the one old reading, 5 to 6 points a run, tranche 1 would take about half a window `(estimate)`. The driver resumes, so a tranche can span windows.
- What three repetitions can show `(estimate)`: with M1's standard deviation of $0.20, the difference between two arms' means has a standard error of $0.16 on one task (3 cells each) and $0.09 over the three tasks (9 each). So about $0.32 on one task and $0.19 over three, at two standard errors. A2 and A3 are expected above that. A change the size of one sonnet lens, $0.19 to $0.20, would not show. Tranche 1 replaces the $0.20 with a measured figure per task.

## 14. Execution phases

Each step ships alone and leaves `npm test` green. Tasks: [TODO_WORKFLOW.md](TODO_WORKFLOW.md#phase-6-the-build-loop-eval). Steps 6.3, 6.4 (its `validate`), 6.7 and 6.8 touch something outside this repo or spend the plan, and each needs Alon's yes.

| Step | Ships | Can be checked by |
|---|---|---|
| 6.0 | Phase 6 recorded where the older docs end at row 5: a dated note under the table in audit section 6, the README's phase table | reading them |
| 6.1 | `--result-tag`: the narrow clone, the push to `eval-<run id>`, the default-branch read that survives it (U4) | tests against `test/fake-sbx.mjs`; git alone for U4 |
| 6.2 | `--verify` and `--verify-gate`: gate rows through the real `openLedger`; the roster and `ledger report` on such a ledger (U7); the Phase 4 exit check skips them (R9) | tests |
| 6.3 | In `harness-fixture`: branches `base/1.2` and `base/1.3`; protection on them and on `main` | `git ls-remote`; the GitHub API |
| 6.4 | `evals/tasks/` for T1, T2, T3 with their checkers; `src/score.ts`; `eval validate` and `eval score`; the `npm` setup command (U3) | tests; then `validate` in a real sandbox, no model |
| 6.5 | `eval run`: plans, the fingerprint, the caps, `--go`, resume, the lost-cell rule; `evals/arms/`; the two plan files | tests; `eval run` without `--go` prints tranche 1 |
| 6.6 | `eval report` | a test over score rows written by hand, with a lost cell and a checker error among them |
| 6.7 | Tranche 1: nine baseline runs; its report in `docs/handoff.md` | the report; Alon reads the plan window before and after (U8) |
| 6.8 | Tranche 2: 27 runs | the report |
| 6.9 | Exit: section 16 | |

## 15. Non-functional requirements

| Requirement | Target | How it is checked |
|---|---|---|
| Dependencies | none added | `package.json` diff |
| Model calls made by eval code | none. Only the stages of a run call a model. | `src/score.ts` and `src/eval.ts` start `sbx` and `git` and nothing else; a test reads what they spawn |
| A result's code on this machine | never (EN6) | the scorer has one way to run a command, `sbx exec` |
| Spend | bounded before a tranche starts (EI6) | `eval run` without `--go` |
| A wave can be repeated | the fingerprint, the plan and the task files are in git | a score row names all three |
| A run without the new flags | unchanged from today | the existing tests of `test/run.test.ts` pass untouched |

## 16. The exit check

Row 6 of the audit's phase plan, recorded on 2026-12-10 as a dated note under the table in audit section 6: "6. Evaluate. A build-loop eval: tasks with held-out checkers, a gate the harness runs, a scorer in its own sandbox, a driver for a baseline and arms. Exit: an arm's effect on solved, wrong claims and cost is reported next to the spread of baseline reruns of the same tasks, and no number in the report comes from a stage's own claim."

| Part | Proves | How |
|---|---|---|
| A. The instrument holds | EI1 to EI8 | `node --test "test/*.test.ts"`, with the tests of steps 6.1 to 6.6. No sandbox, no model. |
| B. The checkers are sound | EI3 | `node src/eval.ts validate` passes for every task of the wave, in a real sandbox |
| C. The noise floor is known | a baseline spread per task | tranche 1's report |
| D. The arms are judged | each arm has its numbers beside that spread | tranche 2's report, with every planned cell scored or its loss explained |

Phase 6 is done when A and B pass on merged `main`, C and D are in `docs/handoff.md`, and Alon has written a keep or a reject beside each arm. A rejected arm stays on record with its numbers.

---

# Part C. Task profiles in the harness runtime

Version: 0.1 · Status: **proposed, not confirmed by Alon** · Owner: Alon Baron · Written: 2026-12-14

Contract: [SOURCE_OF_TRUTH.md Part C](SOURCE_OF_TRUTH.md#part-c-task-profiles-in-the-harness-runtime) · Tasks: [TODO_WORKFLOW.md Part C](TODO_WORKFLOW.md#part-c-task-profiles) · The loop side: claude-skills `docs/task-profiles.md` and `workflows/build-loop.js`, branch `feature/task-profiles`

Every line below is `(proposed)` until Alon confirms it. References to claude-skills were read at that branch on 2026-12-14.

## 17. What changes in `src/run.ts` and `src/loop.ts` (proposed)

| Piece | Change (proposed) |
|---|---|
| `--profile <auto\|engine\|mechanical\|docs\|fix>` | Validated; set as the loop's `profile` over whatever `--config` says. Absent: nothing is set, so `--config`'s `profile` or the loop's default `auto` applies. |
| Loop args | `pluginRoot: "/home/agent/plugin"` and `pushEachStage: false` are set last, over `--config`: the harness does the pushing. `models` gets a flat `build: "opus"` under `--config`'s own `models`, so the engine profile builds on opus (Alon, 2026-12-15); the loop applies a flat key to engine only, so docs and fix build on sonnet and mechanical on opus, as the loop sets them. |
| Copy list | `.claude-plugin/`, `hooks/`, `scripts/` of the plugin, and this repo's `vm/`. `scripts/` brings `affected-tests.mjs` (and the ledger, which no stage needs). Still no path under `evals/` (EI2). |
| `runLoop(script, args, runStage, log, { serial })` | `serial` true (the default): `parallel(fns)` awaits each function in turn and keeps the caller's share, 1. `serial` false (`--parallel-lenses`): `Promise.all`, each share multiplied by the count, as before. |
| `pushBranch(branch, why)` | The one push to a branch: `git -C <repo> push --quiet <url> refs/heads/<b>:refs/heads/<b>`. Refuses a protected branch or a name that is not one refspec. The final push calls it and fails the run on an error; the mid-run push calls it after each stage whose ledger row is `ok` and only logs an error. Not called before the end with `--result-tag` or `--verify-gate` (SoT PI2). |
| Resume line | The last branch the run pushed is kept. A run that ends with a non-zero exit, or on SIGINT/SIGTERM, with such a branch, ends its log with `resume: <command>`, where the command is this run's arguments with `--branch`, `--task` and `--tasks` replaced by `--branch <b> --task <id>` (the row the planner picked last, else `--task`). An argument that needs quoting is quoted for bash (`"..."`, with `\` before `"`, `\`, `$` and backtick), or on Windows for PowerShell (`'...'`, a `'` inside doubled); the watchdog reads both. |
| Rows closed line | Before its last line, every run that reaches its end or is interrupted prints `rows closed: <k>`: the count of `close:<id>` stages (not `close:batch`) whose ledger row is `ok` and whose result says `ok: true`. The watchdog reads it (section 20). |
| Gate after `fix:batch:r1` | `gate:batch-fix1`, with no task id. `review:*` and `close:*` stages get no gate. A light build that returned `escalate: true` gets no build gate. |
| `EVAL_RUN_FLAGS` in `src/score.ts` | `["--result-tag", "--parallel-lenses", "--profile", "engine", "--no-gate"]`: the flags every eval cell's `src/run.ts` command carries (step 2 of section 11.3 gains the last four; `--no-gate` keeps the usage gate and its probes out of a cell). `eval run` (task 6.5) builds its command from it. |

## 18. Failure paths (proposed)

| Case | What happens (proposed) |
|---|---|
| A mid-run push fails | One log line `push after <label> failed (exit <n>): ...`; the run goes on. The final push is tried as before. |
| `--verify-gate`, and the `end` gate is not ok | No mid-run push was made, so nothing is on the remote and there is no resume line (SoT 7.5, PS4). |
| The loop has `main` or the default branch checked out after a stage | No mid-run push, no log line (the planner may not have opened the branch yet). |
| A usage limit, cap or failure after a branch was pushed | Exit as before; the last log line is `resume: node src/run.ts ... --branch <b> --task <id>`. The sandbox is stopped, not removed, as before. |
| No branch was pushed | No resume line: there is nothing on the remote to resume from. |
| `--branch <feature branch>` | The clone starts from it; the planner finds the `[IN PROGRESS]` row and its `.build-loop/<id>.json` and skips the stages recorded complete (claude-skills `build-loop.js`, plan prompt and `runLight`). |

## 19. Steps (proposed)

| # | What | Proof |
|---|---|---|
| C.1 | `--profile`, serial default and `--parallel-lenses`, the copy of `scripts/`, the loop args, the mid-run push, the resume line, the batch gate label, `EVAL_RUN_FLAGS` | `test/run.test.ts` and `test/eval.test.ts` against `test/fake-sbx.mjs` |
| C.2 | `src/usage.ts`: the usage-window gate (SoT PD2) and the session log of real costs per profile; the gate and the session row in `src/run.ts` (section 20) | `test/usage.test.ts`, `test/run.test.ts` |
| C.3 | `src/watch.ts`: the watchdog that reruns the resume command after a usage limit, once the gate allows (section 20) | `test/watch.test.ts` |
| C.4 | `README.md` flags and resume; `docs/task-profiles.md` for the gate and the watchdog | read by Alon |

## 20. The usage gate and the watchdog (proposed)

| Piece | What it does (proposed) |
|---|---|
| `probe()` | Token from `~/.claude/.credentials.json` (`claudeAiOauth.accessToken`); `GET https://api.anthropic.com/api/oauth/usage` with `Authorization: Bearer <token>` and `anthropic-beta: oauth-2025-04-20`. Reads `five_hour` and `seven_day`: `utilization_precise`, else `utilization`, and `resets_at`. A 401: one `claude -p --model haiku --strict-mcp-config ok`, then one retry. Anything else: `{ source: "unavailable", reason }`. `HARNESS_USAGE_STUB` (a JSON reading) replaces the network, for tests. |
| `<runs>/sessions.tsv` | Header once, then one row per run: start, end, run id, repo, task(s), profile, build model/effort, window % before, after, delta, cost USD, duration min, outcome (`done`, `limit`, `cap`, `failed`, `interrupted`), resumed-from (the run id in `HARNESS_RESUMED_FROM`, which the watchdog sets). Tabs and line breaks in a value become spaces. |
| `estimate(profile, n)` | Per task: the median logged per-task delta of that profile (SoT PD6), else the prior (PD2; `auto` and no profile use engine's). Times n, plus one batch review (29, one measurement on 2026-12-14) when the profile is light (mechanical, fix, docs) and n > 1. |
| `canStart(profile, n)` | `ok` iff current 5-hour % + estimate <= 100 and the 7-day % is below `HARNESS_WEEKLY_MAX` (default 98; SoT PD7); `wait` otherwise, with the `resets_at` of the window that said so (the weekly one first); `unknown` with no 5-hour reading. CLI `node src/usage.ts gate`: exit 0, 3, 4. |
| `src/run.ts` | Gate before the ledger opens (`--no-gate` skips it): `wait` prints the gate line and exits 3; `unknown` is a log line. After the run, a probe for the window after, then the session row. An interrupted run writes its row with no reading after. |
| `src/watch.ts` | Lock `<runs>/watch.lock` (pid; a dead pid's lock is taken over). Gate (the run's rows; the profile is `--profile`, else `--config`'s `profile`, as `src/run.ts` reads it), wait while it says `wait` (until `resets_at` + 2 min, else 10-minute polls). Start `node src/run.ts <args>`, its output shown and kept. Exit 0: done. Exit 2, or exit 1 without the limit line: stop. Exit 1 with a line `usage or rate limit hit during`, exit 4 (cap), 130 (interrupted) or 3 (gate): restart, up to `--max-restarts`; after a limit, ask the gate: `wait` with a `resets_at` first waits until `resets_at` + 2 min, `ok` restarts at once (a 429 with room in the window is a throttle), no `resets_at`: SoT PD4. The restart's arguments are the current ones with `--branch`, `--task`, `--tasks` replaced by the branch and row on the run's last `resume:` line; with no such line, the same arguments. When a run started from a resume line exits 0 and the first arguments had `--tasks n` (no `--task`), the rows closed so far (the sum of every run's `rows closed: <k>`) are taken off n; with rows left, the first arguments start again with `--tasks <left>`, as a restart within `--max-restarts`. `--dry-run` gates and prints the command, starting nothing. Exit 0 done, 1 gave up or failed, 2 bad arguments or a lock held. |
