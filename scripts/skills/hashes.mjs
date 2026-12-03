#!/usr/bin/env node
// Usage: node scripts/skills/hashes.mjs [skill...]
// Prints the SHA-256 of every file of each skill (all skills by default), as YAML:
//
//   - name: tdd
//     files:
//       SKILL.md: <sha256>
//
// A repo that vendors these skills can compare its lock against this output.

import { hashSkill, listSkills } from "./lib.mjs";

const root = process.cwd();
const all = listSkills(root);
const names = process.argv.slice(2);
for (const n of names) {
  if (!all.includes(n)) {
    console.error(`no such skill: ${n}`);
    process.exit(1);
  }
}
for (const name of names.length ? names : all) {
  console.log(`- name: ${name}\n  files:`);
  for (const [file, hash] of Object.entries(hashSkill(root, name))) console.log(`    ${file}: ${hash}`);
}
