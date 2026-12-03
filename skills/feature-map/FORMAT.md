# The feature-map format, version 1

A feature map is plain Markdown in the repo it describes. It tells any agent or tool how to start the app on this machine, decide whether the running copy is fit to use, act on it the way a user would, keep proof of what happened, and stop it again. This file is the whole contract: a reader needs nothing else.

## Layout

```text
docs/verify/
  README.md          how to launch, check, drive, keep evidence, clean up; the feature index
  features/
    <slug>.md        one user-facing feature per file
```

`<slug>` is lowercase kebab-case (`sign-in`, `export-csv`). It names the feature file and the feature's evidence folder.

## Shared conventions

- **Headings are the interface.** Readers find sections by exact H2 text (`## Launch`). Keep the H2s below in the order given; H3s and prose inside a section are free.
- **Runnable blocks.** Launch, Check and Cleanup in the README, and How to drive it in a feature file, each hold exactly one fenced block tagged `sh` or `bash`. A reader runs it unchanged from the repo root, with the shell its tag names. Any other code in the map (sample output, a JSON body) uses another tag, such as `text` or `json`, so it is never mistaken for a command.
- **Exit codes carry the answer.** Every runnable block exits 0 on success and non-zero otherwise, so a reader needs no prose to know the result.
- **Variables.** Two are part of the format, and the app's own (a port, say) may be added:

  | Variable              | Default            | Meaning                                                                           |
  | --------------------- | ------------------ | --------------------------------------------------------------------------------- |
  | `VERIFY_RUN_DIR`      | `.verify/run`      | One instance's scratch state: data directory, PID file, logs. Cleanup deletes it. |
  | `VERIFY_EVIDENCE_DIR` | `.verify/evidence` | Proof captured by drives. Nothing in the map deletes it.                          |

  Every runnable block sets the defaults it needs itself (`: "${VERIFY_RUN_DIR:=.verify/run}"`), so each block runs on its own in a fresh shell, and a reader that exports a variable first redirects every block that uses it.

- **Secrets stay out.** A test account's password or a token is a variable with no default. The Launch table names it, and a block that needs it fails with its name when it is unset. A map never holds a secret's value.
- **Localhost only.** Every process the map starts listens on `127.0.0.1` or `::1`, and the app talks only to services on the same machine.

## Parsing rules

A reader that parses a map, and a writer that wants to be parsed, follow these:

1. **Heading.** A heading is a line that is exactly `#` or `##` or `###`, one space and its text, with no trailing `#`s. Setext headings (text underlined with `=` or `-`) are not headings. A line inside a fenced block is never a heading, so a `## ` comment in a shell block ends nothing.
2. **Section.** A section runs from its heading to the next heading of the same or a higher level, or to the end of the file.
3. **Fence.** A fenced block opens with three or more backticks or tildes and closes with a line of the same character, at least as long, and nothing else. A runnable block's info string is exactly `sh` or `bash`.
4. **Version.** The first non-blank line after the README's H1 is exactly `<!-- feature-map: 1 -->`. A reader that finds another version, or none, stops.
5. **Index entry.** Each entry under `## Features` is one line, never wrapped, matching `- [<title>](features/<slug>.md): <text>`, optionally ending ` (not drivable locally)`. Configure the repo's formatter not to wrap these lines if it would.
6. **Running a block.** Write the block's body to a temporary file and run it as `sh <file>` or `bash <file>`, as its tag says, from the repo root, with standard input from `/dev/null`. Piping a block into a shell lets any command in it that reads standard input swallow the rest of the block.
7. **Further H2s.** Extra H2s may follow the last H2 the format names, in the README and in feature files; readers ignore them.

## README.md

The file starts with an H1 naming the app, then the line `<!-- feature-map: 1 -->` so a reader can confirm the format and version. Then these H2s, in this order:

### `## Launch`

A table with the columns Variable, Default and Meaning, one row for every variable the runnable blocks read (the two above, the app's own, and any secrets), then the runnable block. The block:

1. starts from nothing: exits non-zero if `$VERIFY_RUN_DIR` already exists (run Cleanup first), then creates it and an empty data directory inside it, installs dependencies, including what the Drive harness needs (browsers, drivers), builds, runs migrations and loads seed data, as the app needs;
2. starts each long-lived process in the background, bound to localhost, and appends its PID to `$VERIFY_RUN_DIR/pids`, one per line. The PID is the server process itself, not a package-manager or shell wrapper that would survive or orphan it. A service run in a container publishes its ports on `127.0.0.1` only, and its container ID goes to `$VERIFY_RUN_DIR/containers` instead. An app with no long-lived process (a CLI, say) writes neither file;
3. sends logs to `$VERIFY_RUN_DIR/*.log`;
4. waits until the app is **usable** and exits 0, or gives up after a stated time and exits non-zero with the log tail.

After the block, prose says what "usable" means for this app and why a weaker signal (a port that accepts connections, a health route that answers) is not enough. If the app keeps no state, the section says so and names what was checked to know it.

### `## Check`

One read-only runnable block that answers: is the running instance worth driving? It changes nothing. It exits 0 and prints one line when the instance is usable; otherwise it exits non-zero and prints the first reason found. Typical tests: each PID in `$VERIFY_RUN_DIR/pids` is alive, the port is held by that PID and not by another program, the usable signal from Launch holds, and the instance serves the current build. For an app with no long-lived process, Check confirms the built artifact is current.

A reader runs Check before the first drive and again after any drive that fails or surprises it.

### `## Drive`

Prose, no runnable block. It names the harness (the tool that acts as the user: a browser driver, an HTTP client, a terminal session), what Launch installs for it, and the stable handles this repo offers, as a table:

| Handle | What it is | Defined in |
| ------ | ---------- | ---------- |

Handles are test IDs, accessible roles and names, labels, routes, command names and prompt strings, each taken from the code with the file that defines it. Coordinates, tab order and generated class names are not handles.

### `## Evidence`

What a drive captures and where. Each feature's drive writes to `$VERIFY_EVIDENCE_DIR/<slug>/`. The section lists the kinds of evidence (a screenshot of the end state, the text read from it, response bodies, a copy of the server log) and the standard they meet: they come from the path a user takes, they show the action and the state it produced, and they include side effects (rows, files, messages) as well as what is on screen.

### `## Cleanup`

The runnable block stops the instance and keeps the proof. It:

1. stops only the PIDs listed in `$VERIFY_RUN_DIR/pids`, and each only while it still runs the command Launch started (checked with `ps -o command= -p <pid>`), since a PID left from a crash or a reboot may now belong to another program; never a process found by name. Containers are stopped by the IDs in `$VERIFY_RUN_DIR/containers`;
2. waits for them to exit, escalating to a forced kill after a stated time;
3. confirms that no process it stopped still holds a port. A port held by a program the map did not start is reported and does not fail Cleanup;
4. deletes `$VERIFY_RUN_DIR`;
5. leaves `$VERIFY_EVIDENCE_DIR` untouched and lists what it holds.

Running it when nothing is running succeeds and changes nothing.

### `## Features`

The index: one list item per file in `features/`, and no others, in the form

```text
- [Title](features/<slug>.md): one line on what a user gets from it.
```

A feature that cannot be driven on this machine (it needs a remote service with no local stand-in, say) ends its line with `(not drivable locally)`.

## features/&lt;slug&gt;.md

An H1 with the feature's title, then these H2s, in this order:

- **`## What it is`**: what the user gets, in their terms, and the code that implements it.
- **`## How a user reaches it`**: the path from launch: the URL, menu, command or prior step, and any precondition such as a signed-in account or seeded record.
- **`## How to drive it`**: the runnable block. It assumes Check passed, acts through the harness and handles named in the README, writes its evidence to `$VERIFY_EVIDENCE_DIR/<slug>/`, and exits 0 only when every item under End state was observed. A failing drive still writes what it saw and names the step that failed, so the evidence explains the failure. A feature marked `(not drivable locally)` has no block here; the section names the missing prerequisite instead.
- **`## End state`**: the observable facts that prove the feature works, as a list. Each one is asserted by the drive.
- **`## Gotchas`**: what makes the feature fail or mislead: timing, loading and error states, data it depends on, harness traps. If none were found, the section reads `None known.`

## Reading a map

A tool that verifies an app from its map:

1. Confirm `<!-- feature-map: 1 -->` in `docs/verify/README.md`.
2. Run Cleanup, so the run starts from nothing.
3. Run Launch. Non-zero: run Cleanup, then stop and report Launch's output.
4. Run Check. Non-zero: run Cleanup and stop.
5. For each feature to verify, run its How to drive it block. After a non-zero exit, run Check before the next feature.
6. Run Cleanup, then confirm the evidence is still in `$VERIFY_EVIDENCE_DIR`.
