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

The map commits nothing else. Helper scripts its blocks need are written by Launch into `$VERIFY_RUN_DIR` (see Helper scripts, under Launch).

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

  "On its own" means a block needs no shell state from another block: no variable, function or `cd` carries over. It does not mean a block runs without Launch. Check, the drives and Cleanup may use files Launch wrote into `$VERIFY_RUN_DIR` (a helper script, a generated secret, a connection URL), because a reader runs Launch and then Check before any drive (see Reading a map). Check fails when a file the drives use is missing, so a drive never starts without it.

- **Secrets stay out.** A test account's password or a token is a variable with no default. The Launch table names it, and a block that needs it fails with its name when it is unset. A map never holds a secret's value.
- **Throwaway secrets.** A secret that only this instance and its drives use, and that nothing off this machine checks, may be generated instead: say, the key a webhook receiver verifies signatures with, which the drive also signs its requests with. When its variable is unset, Launch writes a random value to a file in `$VERIFY_RUN_DIR`, created readable by the current user only (`umask 077`). Cleanup deletes it with the run directory. Every block that needs the secret, Check's test for missing files included, reads the variable when it is set and the file otherwise. A value the reader exports is used as given and reaches processes only through the environment, never a file. In the Launch table its Default is `generated`, and its Meaning names the file. Neither kind of value goes on a command line, where `ps` shows it, or into evidence.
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
2. starts each long-lived process in the background, bound to localhost, and appends a line for it to `$VERIFY_RUN_DIR/pids` (see The pids file, below). The PID is the server process itself, not a package-manager or shell wrapper that would survive or orphan it. A service run in a container publishes its ports on `127.0.0.1` only, and its container ID goes to `$VERIFY_RUN_DIR/containers` instead. An app with no long-lived process (a CLI, say) writes neither file;
3. sends logs to `$VERIFY_RUN_DIR/*.log`;
4. waits until the app is **usable** and exits 0, or gives up after a stated time and exits non-zero with the log tail.

After the block, prose says what "usable" means for this app and why a weaker signal (a port that accepts connections, a health route that answers) is not enough. If the app keeps no state, the section says so and names what was checked to know it.

**The pids file.** Each line is `[<name> ]<pid>`: an optional name, then the PID, which is always the last field, so a block reads it with `awk '{print $NF}'`. `<name>` is one lowercase word, unique in the file, that the README also uses for that process (`db`, `api`, `worker`). With several processes each line should have a name, so Check and Cleanup can tell the processes apart, report which one failed and handle each as it needs. A bare PID line stays valid.

**A port held by a child.** Sometimes the port is held not by the process Launch started but by a child it starts: a library that spawns a database server, a supervisor that forks its workers. Launch then records the child as well, under its own name and after its parent, once its PID is known (from a PID file the child writes, say, checked against the child's command line). Check confirms that the port's holder is that child and that its parent is the recorded parent. `ps -o ppid= -p <pid>` pads its output with spaces and prints nothing once the process is gone, so strip the spaces (or compare numerically) and treat empty output as a dead child. A child that daemonizes, or is re-parented to PID 1 when its parent exits, can't pass the parent test; for such a child, Check confirms its own command line instead (its data directory, say), and the prose says why. Cleanup can then stop the child even when the parent died without stopping it.

**Readiness from a log line.** "Usable" can depend on a state that no route reports. A background worker that has connected to its queue often says so only in its log, and a job queued before then waits with nothing to take it. Launch then waits for that line in this run's log, as well as for any route, and the prose quotes the line exactly and names the code that prints it. A log line says what was true when it was written, so Check also confirms that the process that wrote it is still alive and that the routes still answer.

**Helper scripts.** The blocks may need code the repo doesn't have: a local entry point (below), a client that signs requests as the real sender would, a script that prints database rows as JSON. Launch writes each one into `$VERIFY_RUN_DIR` from a quoted heredoc (`<<'EOF'`, so the shell expands nothing in it), and Check and the drives run it from there. A helper imports the repo's code rather than copying it. `$VERIFY_RUN_DIR` may lie outside the repo, and an import resolves from the script's own folder, so a helper finds the repo from the working directory, which is the repo root for every block: an absolute path built from it, a module search path set to it (`PYTHONPATH=.`, `NODE_PATH`), or the root passed as an argument. Nothing is committed outside `docs/verify/`, product code stays as checked out, and Cleanup deletes the helpers with the run directory. Drive names each helper and what it does.

**A local entry point.** Sometimes the app's real entry point can't run here as it stands: it listens on every interface or on a fixed port, or it builds clients for remote services. Launch may then start a helper that calls the same code the entry point wires up (a server factory, a worker's start function), with these changes and no others:

- the listen address and port;
- stand-ins for remote services that the repo already has, such as the fakes its own tests use;
- the configuration the real entry point reads (a database URL, the generated secret), passed in from the same variables and files the rest of the map uses.

The prose names the real entry point, each change and why it was needed. The map does not verify what was replaced (the real call to a remote service), so a feature that is only that behaviour stays `(not drivable locally)`. When the repo has no such seam, or a stand-in would have to be written for the map, the features that entry point serves are `(not drivable locally)`.

For example, a webhook receiver's `main` listens on `0.0.0.0:8080` and builds a live client for the vendor that sends the webhooks. Its server factory takes that client as an argument, and the repo's tests pass it a fake. Launch writes a helper that calls the factory with the fake and listens on `127.0.0.1`, and the prose says so.

### `## Check`

One read-only runnable block that answers: is the running instance worth driving? It changes nothing. It exits 0 and prints one line when the instance is usable; otherwise it exits non-zero and prints the first reason found. Typical tests: each PID in `$VERIFY_RUN_DIR/pids` is alive, the port is held by that PID (or by its recorded child) and not by another program, the usable signal from Launch holds, the files Launch wrote for the drives are there, and the instance serves the current build. For an app with no long-lived process, Check confirms the built artifact is current.

A reader runs Check before the first drive and again after any drive that fails or surprises it.

### `## Drive`

Prose, no runnable block. It names the harness (the tool that acts as the user: a browser driver, an HTTP client, a terminal session), what Launch installs for it, and the stable handles this repo offers, as a table:

| Handle | What it is | Defined in |
| ------ | ---------- | ---------- |

Handles are test IDs, accessible roles and names, labels, routes, command names and prompt strings, each taken from the code with the file that defines it. Coordinates, tab order and generated class names are not handles.

### `## Evidence`

What a drive captures and where. Each feature's drive writes to `$VERIFY_EVIDENCE_DIR/<slug>/`. The section lists the kinds of evidence (a screenshot of the end state, the text read from it, response bodies, a copy of the server log) and the standard they meet: they come from the path a user takes, they show the action and the state it produced, and they include side effects (rows, files, messages) as well as what is on screen.

An app with no UI has no screen to capture. Its evidence is the record of each step and of what the step changed, for example:

- `steps.txt`: each command run or request sent, in order, with the exit code or status that came back; a failing drive's last line is the step that failed;
- the response status, headers and body of each request, as received (`response.json`);
- a CLI command's standard output and standard error, kept apart, with its exit code;
- the rows, files or messages the action produced, read back after it (`rows.json`);
- a copy of each service's log at the end of the drive, since Cleanup deletes the originals with the run directory.

A success status shows a request was accepted, not what it changed, so read the change back. Evidence never holds a secret, a generated secret or a connection string with a password in it.

### `## Cleanup`

The runnable block stops the instance and keeps the proof. It:

1. stops only the PIDs listed in `$VERIFY_RUN_DIR/pids`, and each only while it still runs the command Launch started (checked with `ps -o command= -p <pid>`), since a PID left from a crash or a reboot may now belong to another program; never a process found by name. A recorded child is stopped after its parent, and only while its own command line is still the child's (the parent's command does not apply to it). Containers are stopped by the IDs in `$VERIFY_RUN_DIR/containers`;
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
- **`## End state`**: the observable facts that prove the feature works, as a list. Each one is asserted by the drive. Prefer facts that stay true once reached: a row in an append-only table (an event log, an audit trail, a status history), a final status, a call a fake recorded. A job on a queue that a running worker drains is not one: the worker may take it before the drive looks, so a drive asserting on it passes or fails by timing. Assert on what the job leaves behind instead, or on the queued job only where nothing in this instance consumes it, and say which in Gotchas.
- **`## Gotchas`**: what makes the feature fail or mislead: timing (a queue a worker drains, say), loading and error states, data it depends on, harness traps. If none were found, the section reads `None known.`

## Reading a map

A tool that verifies an app from its map:

1. Confirm `<!-- feature-map: 1 -->` in `docs/verify/README.md`.
2. Run Cleanup, so the run starts from nothing.
3. Run Launch. Non-zero: run Cleanup, then stop and report Launch's output.
4. Run Check. Non-zero: run Cleanup and stop.
5. For each feature to verify, run its How to drive it block. After a non-zero exit, run Check before the next feature.
6. Run Cleanup, then confirm the evidence is still in `$VERIFY_EVIDENCE_DIR`.
