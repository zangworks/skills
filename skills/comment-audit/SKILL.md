---
name: comment-audit
description: Audit code comments for workaround excuses, unenforced constraints, restatements and stale claims. Use when reviewing a diff, before opening a PR, or when asked to clean up comments.
---

# Comment audit

A comment cannot be enforced, and agents copy it. An excuse for a workaround ("timer needed because...") and a rule nothing checks ("do not remove") both read as the established pattern, so the next agent repeats the workaround and guards the rule by hand. Audit comments, and find the code change that makes each one unnecessary.

## Scope and mode

Audit the files or diff the caller names. Otherwise audit the diff since the branch left the base branch (the merge-base with `main` unless told otherwise), uncommitted changes included: every comment the diff adds or touches, and every comment on code it changes.

**Report** is the default; change nothing. Edit only when the caller says so in plain words ("fix them", "apply"). A review stage always reports.

## Kinds

Read every comment in scope and give each exactly one kind:

- **excuse**: justifies a workaround ("needed because", "hack", "for now", "otherwise X breaks").
- **constraint**: states a rule nothing checks ("do not remove", "must match X", "call A before B"). Search for a type, test or lint that already enforces it; a rule that is enforced is keep.
- **restates**: says what the next line, or another comment, already says.
- **stale**: claims something the code no longer does. Read the code to confirm.
- **keep**: explains something the repo cannot change (a vendor quirk, a spec reference, a licence header), or gives a true reason for correct code. Leave it alone. A reason that cites a recorded design decision, or something outside the repo, is keep; a reason that blames the repo's own code is an excuse.

When unsure, list the comment under the likelier kind, marked **unsure**, with that kind's replacement.

## Proposed replacement

- **excuse**: propose the root-cause fix that makes the workaround, and then the comment, unnecessary. Never a guard on the symptom (retry, delay, null check, suppression), which makes the workaround permanent. When the cause is out of scope, report it open and say where it lives.
- **constraint**: offer the cheapest thing that enforces it: a type, then a test, then a lint rule. Encode it, then delete the comment, only with a human's approval; with none, list the offer and leave code and comment unchanged.
- **restates**: delete it. When it repeats another comment, keep the copy at the code that defines or does the thing, and delete the rest.
- **stale**: the corrected text, or delete it.

## Reply

Lead with counts per kind, keeps included. Then one line per finding: `file:line`, kind, proposed replacement. Close with the open items: out-of-scope root causes, constraint offers awaiting approval, and unsure findings.

In edit mode, apply the restates and stale fixes and each excuse fix that is in scope. Then reply the same way, marking each finding applied or open.
