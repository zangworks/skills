---
name: feature-map
description: Feature map: write or maintain docs/verify/, a repo's map for launching its app locally, driving each user-facing feature and keeping evidence. Use when asked for a feature map or to make an app's behaviour verifiable, when proving a change in the running app and the repo has no docs/verify/, or when the app changed and its map may have drifted.
---

# Feature map

A feature map is `docs/verify/` in the repo you are working in: a README that says how to launch, check, drive and clean up the app, plus one file per user-facing feature. Agents and tools that never saw the app read it cold to prove a change works. Its format is an interface other tools parse: read [`FORMAT.md`](FORMAT.md) before writing or editing a map, and keep its headings exactly.

**Create** when `docs/verify/README.md` does not exist; **maintain** when it does. If it exists without `<!-- feature-map: 1 -->`, it is some other document: ask before converting it. With no user present, leave it unchanged, end the run with that question as its outcome, with your recommended answer, and stop.

## Ground rules

- **Localhost only.** Bind every server you start to `127.0.0.1` (or `::1`), and point the app only at services on this machine. When a feature needs a remote service and the repo has no local stand-in, map it as `(not drivable locally)`, name what it needs, and leave its endpoints and credentials unset.
- **Observed, never invented.** Every command, port, route and handle in the map comes from the code and has been run. A claim you read in a test, comment or doc goes in only after the running instance confirms it: tests often exercise a narrower app than the one Launch starts. Ask the user only what the code cannot show (a test account's credentials, which of several surfaces matters most), and say what you looked at first. With no user present, list those questions in the hand-over instead of waiting.
- **Secrets go in the environment.** Credentials the user gives you are exported for the run, never written into `docs/verify/`; the map names them as variables with no default.
- **Product code stays as checked out.** You write `docs/verify/` and add `.verify/` to `.gitignore` when it is missing. When the app fails to build or launch, report the command and its output instead of patching the app.
- **Stop by PID.** Stop only processes whose PIDs (or container IDs) the map recorded when it started them.

## Create

1. **Survey the repo.** Find, each with the file that shows it:
   - the surfaces a user touches: web pages, an API, a CLI, a desktop window;
   - how the app starts: package scripts, a Procfile, a Makefile, the README, CI;
   - what it stores and how storage is created: databases, files, migrations, seed data;
   - the configuration it reads, with defaults: ports, hosts, env vars;
   - the harness the repo already uses to act as a user (Playwright, Cypress, an HTTP test client, a terminal driver), and its stable handles: test IDs, roles, labels, routes, commands;
   - the user-facing features: every route, page, command or menu entry a user can reach.

   Done when every item has a file behind it, or a note that the repo has none (no database, say).

2. **Write `docs/verify/README.md`** to FORMAT.md, running each block as you write it.
   - Launch records the PID of the process that listens. Run the command the package script wraps, not the package manager: a wrapper has its own PID, so Check's port-owner test would fail, and some wrappers do not pass signals on.
   - Check fails on the weaker signals Launch rejects, such as a health route that answers while the page is missing.
   - Drive acts on the instance Launch started. A repo's test runner often starts its own server from its config; use the harness's library or CLI directly when it does.
   - The repo has no harness: pick one that runs without editing the repo (`curl` for HTTP, the CLI itself, `tmux` for a terminal app, `npx playwright@<version>` for a browser), and say so in Drive.
   - A service in a container: publish its ports on `127.0.0.1`, record its container ID and stop it by that ID.
   - No long-lived process (a CLI): Launch builds and records no PID, and Check confirms the build is current.
   - A server that cannot bind to localhost without a code change: map its features `(not drivable locally)` and say why.

   Done when every block has run and exits as FORMAT.md says.

3. **Write one feature file per user-facing feature**, to FORMAT.md, and list each in `## Features`. Done when every entry point from the survey belongs to exactly one feature file.
4. **Pass the repo's own checks.** Run its formatter on `docs/verify/` and its check command, since a format check usually covers Markdown too. Done when the map adds no failure.
5. **Prove the map** (below).
6. **Hand over.** Report the features mapped, the proof's evidence path, anything marked `(not drivable locally)` and why, and the questions only the user can answer.

## Prove

A map that has not been run is a draft. Run it from its own text, as a reader would:

1. Run Cleanup, so you start from nothing.
2. Run Launch. It exits 0.
3. Run Check. It exits 0. Then take away one thing the usable signal depends on (move the build output aside, stop the database), run Check and see it exit non-zero, put it back and see Check exit 0 again. This shows Check tests usability, not just a live process.
4. Run one feature's drive block. It exits 0 and writes evidence to `$VERIFY_EVIDENCE_DIR/<slug>/`. Open the evidence and confirm it shows the End state, not an error or loading screen.
5. Run Cleanup. Every recorded PID is gone, the ports are free and `$VERIFY_RUN_DIR` is deleted.
6. Run Check again. It now exits non-zero, which shows Check can tell a dead instance from a live one.
7. Confirm the evidence from step 4 is still in `$VERIFY_EVIDENCE_DIR`.

When a step fails, run Cleanup before you change anything, fix the map, and start again at step 1. Done when one pass completes every step with no edits in between.

## Maintain

The map must match the app as it is.

1. **Index.** Make `## Features` and `features/` list the same slugs, and fix any heading that has drifted from FORMAT.md.
2. **Compare with the code.** For every section and feature file, read the code it cites and the changes since the map was last edited (`git log` on the paths the map names, from the last commit that touched `docs/verify/`). Note every difference in commands, ports, configuration, handles, routes, text and storage.
3. **Find unmapped features.** Search the code for user-facing entry points that no feature file covers, and write a file for each. Done when every entry point belongs to exactly one feature file.
4. **Drive every feature**, not one: Launch, Check, every drive block, Cleanup, confirm the evidence survived.
5. **Sort each difference:**
   - **Drift**: the code changed on purpose and the map is stale. Signs of intent: a commit that says so, tests updated to the new behaviour. Fix the map.
   - **Possible regression**: the map describes behaviour the app no longer has, and nothing shows the change was meant; the tests often still expect the old behaviour. Leave that part of the map as it is and report it with the map's line, the code, and the evidence from the drive.
6. **Prove again.** Pass the repo's checks (Create step 4) and run Prove, since a fixed block has not run yet. Leave a feature kept as a possible regression out of the drive. Done when one pass completes with no edits.
7. **Report**: drift fixed, features added, possible regressions with evidence, features not drivable locally, and the evidence path from step 6.
