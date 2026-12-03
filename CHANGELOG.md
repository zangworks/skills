# Changelog

Each release is a tag cut from the merge commit that sets `version` in
`.claude-plugin/plugin.json`. Local edits to forked skills are listed here, skill by skill, with
the reason; [`UPSTREAM.md`](UPSTREAM.md) records where each fork came from.

## v0.5.0

**Breaking:** `setup-matt-pocock-skills` is removed, so anyone who installed the plugin and runs
it loses it (see Removed).

Forked skills now work in an unattended run: an agent run with no user present, which may be
barred from editing domain docs and may reach the issue tracker only through the repo's
documented conventions. The shared rule: where a skill would ask the user and wait, a run with no
user present ends with the question as its outcome, with a recommended answer, and stops. One
exception: `code-review` with no spec keeps reviewing, and says so in its report.

### Removed

- **`setup-matt-pocock-skills`**: removed. It was forked only because `code-review`, `to-spec`,
  `to-tickets`, `triage` and `wayfinder` told the agent to run it first. Those skills now read the
  repo's own agent docs instead (below), so nothing here needs it. Its local-markdown wayfinding
  rules moved to `wayfinder/LOCAL-TRACKER.md`. Its provenance stays in `UPSTREAM.md`; upstream
  still has it.

### Changes a user present also sees

- **`grilling`**: a round holds at most two related questions, each settling one decision, each
  with a recommended answer; the rest wait for later rounds. Reason: smaller rounds are easier to
  answer well.
- **`code-review`**, **`to-spec`**, **`to-tickets`**, **`triage`**: read the tracker, how to
  publish to it and the triage labels from the repo's own agent docs, not from the setup skill.
  `to-spec` and `to-tickets` ask the user when those docs say nothing; `triage` uses the
  canonical label names and says so. Reason: the setup skill is gone.
- **`wayfinder`**: with no tracker documented, it falls back to local markdown, run by the rules
  in `LOCAL-TRACKER.md`. Reason: the setup skill, which held those rules, is gone.
- **`prototype`**: the pointer it leaves on the implementation issue goes through the repo's
  documented tracker conventions. Reason: a run may not reach the tracker directly.
- **`domain-modeling`**, **`triage`**: where the repo's own instructions forbid editing
  `GLOSSARY.md`, ADRs or `.out-of-scope/` files, they propose the edit (text and file) and leave
  the files unchanged. Reason: some repos reserve these files for humans.

### Changes with no user present

- **`code-review`**: a missing fixed point ends the run as a question (recommended: the
  merge-base with the default branch). A missing spec skips the Spec axis, writes "Spec not
  reviewed: spec not found" in the report, and ends it with the question of where the spec is,
  with a recommended answer.
- **`diagnosing-bugs`**: a request for more than the redacted output, or for access when no loop
  can be built, ends the run with a recommended answer; the human-in-the-loop script counts as no
  loop.
- **`domain-modeling`**: its challenges to the user's terms become a numbered list with
  recommended answers that ends the run (at `grilling`'s round size when grilling is also in
  use). `GLOSSARY-FORMAT.md`: an unclear context becomes one of those questions.
- **`grilling`**: it never answers its own questions: the run ends with the current round, and a
  finished session ends with one confirmation question.
- **`tdd`**: seams already agreed in the issue or spec being implemented count as confirmed;
  otherwise the proposed seams end the run as questions, before any test is written.
- **`to-spec`**: missing tracker docs end the run as a question. Seams already agreed in the
  conversation or source issue count as confirmed; otherwise the seam check ends the run before
  the spec is written. It publishes through the repo's documented tracker conventions.
- **`to-tickets`**: missing tracker docs end the run as a question. The proposed breakdown and
  its review questions end the run, and nothing is published. It publishes through the repo's
  documented tracker conventions.
- **`triage`**: it reads and writes the tracker only through the repo's documented tracker
  conventions. Anything it would ask, let the maintainer pick, confirm or wait for ends the run
  as numbered questions with recommended answers, after the read-only steps (gather context,
  verify the claim); it applies no role, comment or close on its own.
- **`wayfinder`**: every tracker operation goes through the repo's documented tracker
  conventions. It takes the first frontier ticket it can resolve alone; when only HITL tickets
  remain, it ends with the first one's questions without claiming it. A map with no fog ends with
  the question of how to proceed.
- **`feature-map`** (written here): an existing `docs/verify/README.md` in another format is left
  unchanged and the run ends with the question of converting it, with a recommended answer;
  questions only the user can answer go in the hand-over.

The reason for every change in this section: a run has no one to answer, so it stops with its
questions rather than guessing or waiting.

Unchanged: `codebase-design`, `comment-audit`, `encode-correction`, `grill-me`, `pr`, `research`,
`writing-for-agents`.

## v0.4.0

Adds `feature-map`: writes and maintains `docs/verify/`, a map to launch, check, drive and clean
up an app, with the format documented in `FORMAT.md`.

## v0.3.0

Adds `comment-audit`: flags comments that a fix, type, test or lint should replace.

## v0.2.0

Adds `encode-correction`: turns a mistake that keeps coming back into a check that fails.

## v0.1.0

First release: 16 forked upstream skills with provenance, licences and a plugin manifest.
