# Upstream

The skills below are forks of [mattpocock/skills](https://github.com/mattpocock/skills), taken byte for byte at
tag `v1.3.2`, commit `d1478fcb140db0b93c0c8df17bcfd311844749d0`, then edited here. `upstream.json` holds the
same record for the scripts. [`CHANGELOG.md`](CHANGELOG.md) lists every local edit, skill by skill, with its
reason.

| Skill here | Path upstream | Kind |
|---|---|---|
| `skills/code-review` | `skills/engineering/code-review` | method |
| `skills/codebase-design` | `skills/engineering/codebase-design` | method |
| `skills/diagnosing-bugs` | `skills/engineering/diagnosing-bugs` | method |
| `skills/domain-modeling` | `skills/engineering/domain-modeling` | method |
| `skills/grill-me` | `skills/productivity/grill-me` | workflow |
| `skills/grilling` | `skills/productivity/grilling` | method |
| `skills/pr` | `skills/engineering/pr` | method |
| `skills/prototype` | `skills/engineering/prototype` | workflow |
| `skills/research` | `skills/engineering/research` | workflow |
| `skills/tdd` | `skills/engineering/tdd` | method |
| `skills/to-spec` | `skills/engineering/to-spec` | workflow |
| `skills/to-tickets` | `skills/engineering/to-tickets` | workflow |
| `skills/triage` | `skills/engineering/triage` | workflow |
| `skills/wayfinder` | `skills/engineering/wayfinder` | workflow |
| `skills/writing-for-agents` | `skills/productivity/writing-for-agents` | method |

### Removed

| Skill | Path upstream | Forked | Removed |
|---|---|---|---|
| `setup-matt-pocock-skills` | `skills/engineering/setup-matt-pocock-skills` | v0.1.0, at upstream `v1.3.2` | v0.5.0 |

It was forked because `code-review`, `to-spec`, `to-tickets`, `triage` and `wayfinder` told the
agent to run it first. From v0.5.0 those skills read the repo's own agent docs instead, so nothing here needs it.
The "Wayfinding operations" section of its `issue-tracker-local.md` moved, lightly edited, to
`skills/wayfinder/LOCAL-TRACKER.md`, so `upstream-diff` shows that file as a local addition.

## Licences

- Upstream is MIT licensed. Its licence is kept in
  [`licenses/mattpocock-skills.MIT.txt`](licenses/mattpocock-skills.MIT.txt).
- The **Summary** section of `skills/pr` copies text from HumanLayer's `show-me` skill, as
  `skills/pr/CREDITS.md` says. That text is Apache-2.0 licensed: its licence and HumanLayer's
  notice are kept in [`licenses/humanlayer.Apache-2.0.txt`](licenses/humanlayer.Apache-2.0.txt)
  and [`licenses/humanlayer.NOTICE.txt`](licenses/humanlayer.NOTICE.txt).
- Everything else in this repo is under the MIT licence in [`LICENSE`](LICENSE).

## Keeping forks current

A fork changes only by a pull request. To see what a newer upstream tag would change:

```bash
node scripts/skills/upstream-diff.mjs --tag <newer tag>          # every fork
node scripts/skills/upstream-diff.mjs --tag <newer tag> tdd pr   # just these
```

It prints the diff from each fork to the upstream skill at that tag and changes nothing. Pass
`--clone <path>` to read a local clone instead of fetching. The diff applies with `git apply`
from the repo root; take the changes you want, then update the tag and commit in this file and
`upstream.json`. The local edits in `CHANGELOG.md` show up in that diff as changes back to
upstream's text: keep them unless upstream now covers the same case. `--tag v1.3.2` shows only
the local edits.

To compare these skills with a copy vendored elsewhere, print every file's SHA-256:

```bash
node scripts/skills/hashes.mjs            # every skill
node scripts/skills/hashes.mjs tdd        # one skill
```
