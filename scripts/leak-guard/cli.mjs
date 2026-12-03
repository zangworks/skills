#!/usr/bin/env node
// Usage:
//   node scripts/leak-guard/cli.mjs --base <ref>   scan each commit since <ref> (up to --head,
//                                                  HEAD by default): the files it
//                                                  changed, as that commit left them, and its
//                                                  message; also PR_TITLE, PR_BODY and
//                                                  PR_HEAD_REF (the branch name) if set
//   node scripts/leak-guard/cli.mjs --all          scan every tracked file
//   node scripts/leak-guard/cli.mjs <file>...      scan the named files
// Options: --denylist <file> uses another denylist (tests use one with made-up names).
// Exits 1 when it finds a marker. Output names the file, line and kind, never the matched text.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, relative } from "node:path";
import { parseArgs } from "node:util";

import { DEFAULT_DENYLIST, formatFinding, loadRules, scan, scanFile } from "./guard.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: "string" },
    head: { type: "string", default: "HEAD" },
    all: { type: "boolean", default: false },
    denylist: { type: "string", default: DEFAULT_DENYLIST },
  },
});

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
const gitBytes = (...args) => execFileSync("git", args, { maxBuffer: 1 << 28 });
const list = (out) => out.split("\0").filter(Boolean);

const rules = loadRules({ denylistPath: values.denylist });
const findings = [];
let scanned = 0;

if (values.base) {
  // Every commit, not only the end result: a merge or rebase keeps each commit, and a value one
  // commit adds and a later one removes would still be published in the history. A merge commit
  // is scanned against its first parent, so what the merge itself brings in is scanned too.
  const commits = git("rev-list", "--reverse", "--end-of-options", `${values.base}..${values.head}`).split("\n").filter(Boolean);
  const seen = new Set();
  for (const sha of commits) {
    const commit = sha.slice(0, 12);
    const message = git("log", "-1", "--format=%B", sha);
    for (const f of scan("commit message", message, rules)) findings.push({ ...f, commit });
    for (const path of list(git("diff-tree", "--no-commit-id", "--name-only", "-r", "-z", "--root", "-m", "--first-parent", "--diff-filter=d", sha))) {
      scanned++;
      for (const f of scanFile(path, gitBytes("show", `${sha}:${path}`), rules)) {
        const key = `${f.path}:${String(f.line)}:${String(f.column)}:${f.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push({ ...f, commit });
      }
    }
  }
  // A squash merge builds the commit message on main from the pull request's title and body, and
  // a merge commit's message names the branch.
  const prText = [
    ["pull request title", "PR_TITLE"],
    ["pull request body", "PR_BODY"],
    ["branch name", "PR_HEAD_REF"],
  ];
  for (const [label, name] of prText) {
    if (process.env[name]) findings.push(...scan(label, process.env[name], rules));
  }
} else {
  const files = values.all
    ? list(git("ls-files", "-z"))
    : // Scan paths as the repo will hold them, not with this machine's absolute prefix.
      positionals.map((p) => (isAbsolute(p) ? relative(process.cwd(), p) : p));
  if (files.length === 0) {
    console.error("leak-guard: give --base <ref>, --all, or files to scan");
    process.exit(2);
  }
  for (const file of files) {
    scanned++;
    findings.push(...scanFile(file, readFileSync(file), rules));
  }
}

for (const f of findings) console.log(formatFinding(f));
if (findings.length > 0) {
  console.log(
    `\nleak-guard: ${String(findings.length)} marker(s). Make the text generic; if a marker is in an ` +
      "earlier commit, rewrite the branch so no commit holds it. For a false positive, see the " +
      "README's Leak guard section.",
  );
  process.exit(1);
}
console.log(`leak-guard: ok (${String(scanned)} files)`);
