---
name: encode-correction
description: Turn mistakes that keep recurring in a repo into checks that make them impossible. Use when a human corrects the same mistake twice, when fix commits or reverts repeat a pattern, or when asked to harden a repo against agent errors.
---

# Encode correction

A correction given in chat fixes one change; encoded in the repo, it fixes every later one. Assume the next contributor has a narrow view of the repo, imitates whatever code sits closest, and ships once the build is green.

## 1. Find mistake classes

**Just corrected by a human:** that correction plus the earlier one (or a rule-table row nothing enforced) is the class. Skip the sweep and go to step 2.

Otherwise, read the evidence:

- the last ~200 commits: reverts, and `fix` commits (`fix:`, `fix(scope):`, `fix!:`). Read the bodies, not just subjects: the body usually names the cause.
- review comments on recent pull requests, when the review host is reachable
- decision records that amend or reverse an earlier one
- the agent instruction files (`AGENTS.md`, `CLAUDE.md` and the like) and their rule tables
- code comments that justify a workaround, and existing exception comments

Group by the **wrong move**, not by area: "a retry loop with no final outcome" is a class; "deploy bugs" is not. Two occurrences make a class; one is a candidate to watch. Done when every class cites two occurrences (commit, comment or line) and states the move in one sentence.

Then check whether a later commit already encoded the class. If so, replay the old mistake against that check, record it as encoded, and move on.

## 2. Pick the highest rung that works

For each open class, walk down this ladder and stop at the first rung that holds:

1. **Architecture.** One owner per piece of state, one supported way to do the task, one source for anything now kept in sync by hand. Remove superseded ways so nothing is left to imitate.
2. **Types.** Make the bad state unwritable: a branded type, a closed union, a constructor that validates.
3. **Lint or repo check.** The error message names the replacement: the file, type or function to reach for (`use parseOrder() from orders/parse.ts`, not `forbidden pattern`). An exception goes on the line it excuses, with the reason: `// allow-raw-sql: migration bootstrap, runs before the pool exists`. File-wide and config-wide opt-outs hide new cases.
4. **Behaviour test.** It fails when the behaviour breaks and passes when only internals change.
5. **Docs or agent rule:** only for judgement calls no check can decide; nothing fails when it is skipped.

Rungs combine: an architecture move often needs a check so new code cannot bypass it. Where the pattern is already widespread, fail only on new occurrences: a baseline of existing sites, or a check over the diff.

## 3. Prove it goes red

Replay a real past mistake from the class (in a scratch worktree, or by running the check over its diff) and watch the new guard fail. For an architecture or type change, the proof is that the mistake's diff no longer compiles or trips the bypass check. Name which occurrences the guard would miss. A guard you cannot make go red on a real mistake is **unproven**: say so, and list its rule as enforced by nothing until a guard goes red.

## 4. Keep the rule table

The repo's agent instruction file holds one table: each rule beside what enforces it and the command that runs it. Every rule has a row, and every enforcer has a row; a rule enforced by nothing says so. Add the row with the check. Drop the row once the mistake cannot happen (the old way is deleted, the type forbids it).

## Build or propose

**Human present:** build the guard for each class, most frequent first, one commit per class. Done when each guard has gone red on a real mistake.

**No human present:** propose and stop. Keep draft guards outside the repo, run the proofs read-only, and leave tickets, branches and pull requests to the human.

## Reply

For each class: the evidence, the rung chosen, the proof result, and why each higher rung did not work. Then the rule-table rows to add or drop, the single occurrences to watch, and any evidence source you could not reach.
