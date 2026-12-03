# Changelog

Each release is a tag cut from the merge commit that sets `version` in
`.claude-plugin/plugin.json`. Local edits to forked skills are listed here, skill by skill, with
the reason; [`UPSTREAM.md`](UPSTREAM.md) records where each fork came from.

## v0.5.0

Forked skills now work in an unattended run: an agent run with no user present, which may be
barred from editing domain docs and may reach the issue tracker only through the repo's
documented conventions. Interactive behaviour is unchanged, except for `grilling`'s round size.
The shared rule: where a skill would ask the user and wait, a run with no user present ends with
the question as its outcome, with a recommended answer, and stops.

### Removed

- **`setup-matt-pocock-skills`**: removed. It was forked only because `code-review`, `to-spec`,
  `to-tickets`, `triage` and `wayfinder` told the agent to run it first. Those skills now read the
  repo's own agent docs instead (below), so nothing here needs it. Its provenance stays in
  `UPSTREAM.md`; upstream still has it.

### Changed

- **`code-review`**: reads and fetches issues through the repo's documented tracker conventions,
  in place of telling the user to run the setup skill. With no user present, a missing fixed
  point ends the run as a question (recommended: the merge-base with the default branch), and a
  missing spec skips the Spec axis and ends the report with the question of where it is. Reason:
  a run can't answer a prompt, and the setup skill is gone.
- **`diagnosing-bugs`**: with no user present, a request for more than the redacted output, or
  for access when no loop can be built, ends the run as the outcome; the human-in-the-loop script
  counts as no loop. Reason: a run has no one to ask or to drive.
- **`domain-modeling`**: with no user present, its challenges to the user's terms are collected as
  a numbered list with recommended answers, and the run ends with them instead of settling terms
  itself. Where the repo's own instructions forbid editing `GLOSSARY.md` or ADRs, it proposes the
  edit (text and file) and leaves the file unchanged. `GLOSSARY-FORMAT.md`: an unclear context
  becomes one of those questions. Reason: a run can't answer, and some repos reserve domain docs
  for humans.
- **`grilling`**: asks at most two related questions per round, one decision per question, each
  with a recommended answer; the rest of the frontier waits for later rounds. With no user
  present, it never answers its own questions: the run ends with the current round. Reason:
  smaller rounds are easier to answer well, and a run can't answer.
- **`prototype`**: the pointer it leaves on the implementation issue goes through the repo's
  documented tracker conventions. Reason: a run may not reach the tracker directly.
- **`tdd`**: with no user present, the proposed seams end the run as questions with recommended
  answers, before any test is written. Reason: the skill requires agreed seams, and a run can't
  agree them.
- **`to-spec`**: finds the tracker, how to publish and the triage labels in the repo's own agent
  docs, and publishes through its documented tracker conventions. With no user present, missing
  tracker docs or the seam check end the run as questions, before the spec is written. Reason:
  the setup skill is gone, and a run can't answer.
- **`to-tickets`**: finds the tracker and labels in the repo's own agent docs, and publishes
  through its documented tracker conventions. With no user present, the proposed breakdown and
  its review questions end the run, and nothing is published. Reason: the setup skill is gone,
  and a run can't approve its own breakdown.
- **`triage`**: reads and writes the tracker only through the repo's documented tracker
  conventions, and takes the label mapping from its agent docs (canonical names when there is
  none). With no maintainer present, anything it would ask, confirm or wait for ends the run as
  numbered questions with recommended answers, and it applies no role, comment or close on its
  own. Grilling proposes `GLOSSARY.md` or ADR edits where the repo forbids making them. Reason:
  the setup skill is gone, and triage decisions are the maintainer's.
- **`wayfinder`**: every tracker operation goes through the repo's documented tracker
  conventions, and with no tracker documented it defaults to local markdown under
  `.scratch/<effort>/`. With no human present, a HITL ticket stays open and the run ends with its
  questions; a map with no fog ends with the question of how to proceed. Reason: the setup skill
  is gone, and a HITL ticket needs a human.
- **`feature-map`** (written here): with no user present, an existing `docs/verify/README.md` in
  another format is left unchanged and the run ends with the question of converting it, and
  questions only the user can answer go in the hand-over. Reason: a run can't answer.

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
