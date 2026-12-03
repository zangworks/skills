#!/usr/bin/env node
// Usage: node scripts/skills/check.mjs
// Checks every skill's frontmatter and relative links, the upstream record and its licence
// notices, and the plugin manifest. Prints one line per problem and exits 1 if there are any.

import { checkRepo, formatProblem } from "./lib.mjs";

const problems = checkRepo(process.cwd());
for (const p of problems) console.error(formatProblem(p));
if (problems.length) {
  console.error(`${problems.length} problem(s)`);
  process.exit(1);
}
console.log("skills: ok");
