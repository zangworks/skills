#!/usr/bin/env node
// Usage: node scripts/skills/upstream-diff.mjs --tag <upstream tag> [--clone <path>] [skill...]
// Prints, for each forked skill in upstream.json (or the ones named), the diff from this repo's
// copy to the upstream skill at <tag>. Changes nothing: it reads the upstream repo into a
// temporary directory, or reads the local clone given with --clone.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { UPSTREAM_JSON } from "./lib.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { tag: { type: "string" }, clone: { type: "string" } },
});
if (!values.tag) {
  console.error("usage: upstream-diff.mjs --tag <upstream tag> [--clone <path>] [skill...]");
  process.exit(2);
}

const root = process.cwd();
const upstream = JSON.parse(readFileSync(join(root, UPSTREAM_JSON), "utf8"));
const forks = positionals.length
  ? upstream.skills.filter((s) => positionals.includes(s.name))
  : upstream.skills;
for (const n of positionals) {
  if (!forks.some((s) => s.name === n)) {
    console.error(`not a forked skill: ${n}`);
    process.exit(1);
  }
}

const tmp = mkdtempSync(join(tmpdir(), "upstream-diff-"));
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, ...opts });
try {
  let clone = values.clone;
  if (!clone) {
    clone = join(tmp, "repo");
    run("git", ["clone", "--quiet", "--filter=blob:none", "--no-checkout",
      `https://github.com/${upstream.repo}.git`, clone]);
  }
  run("git", ["-C", clone, "rev-parse", "--verify", "--quiet", `${values.tag}^{commit}`]);
  console.log(`# ${upstream.repo}: ${upstream.tag} (forked) -> ${values.tag}\n`);
  for (const s of forks) {
    const has = run("git", ["-C", clone, "ls-tree", "-d", "--name-only", values.tag, s.path]).trim();
    if (!has) {
      console.log(`## ${s.name}: ${s.path} is gone at ${values.tag}\n`);
      continue;
    }
    if (!existsSync(join(root, "skills", s.name))) {
      throw new Error(`skills/${s.name} is in ${UPSTREAM_JSON} but not in this repo`);
    }
    // a/skills/<name> is this repo's copy and b/skills/<name> upstream's, so the diff's paths
    // read as they would in this repo and the output applies with `git apply` from its root.
    const cmp = join(tmp, "cmp", s.name);
    const out = join(cmp, "b", "skills", s.name);
    mkdirSync(out, { recursive: true });
    cpSync(join(root, "skills", s.name), join(cmp, "a", "skills", s.name), { recursive: true });
    const tar = execFileSync("git", ["-C", clone, "archive", values.tag, s.path], { maxBuffer: 1 << 28 });
    run("tar", ["-x", "-C", out, `--strip-components=${s.path.split("/").length}`], { input: tar });
    // git diff exits 1 when the trees differ, so read its output rather than its exit code.
    const r = spawnSync("git", ["diff", "--no-index", "--no-prefix", "--", `a/skills/${s.name}`,
      `b/skills/${s.name}`], { cwd: cmp, encoding: "utf8", maxBuffer: 1 << 28 });
    if (r.error) throw r.error;
    if (r.status > 1 || r.stderr) throw new Error(r.stderr || `git diff exited ${r.status}`);
    const diff = r.stdout;
    console.log(diff ? `## ${s.name}: changed\n\n${diff}` : `## ${s.name}: same\n`);
  }
} catch (err) {
  console.error(`upstream-diff: ${err.message.trim()}`);
  process.exitCode = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
