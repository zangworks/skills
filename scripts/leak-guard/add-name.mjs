#!/usr/bin/env node
// Adds names to the denylist as salted hashes, without the name touching the repo, the screen or
// your shell history.
//
//   node scripts/leak-guard/add-name.mjs              prompts, input hidden, one name per prompt;
//                                                     an empty line ends
//   node scripts/leak-guard/add-name.mjs < names.txt  reads one name per line from a file; keep
//                                                     it outside the clone, and delete it after
//
// Options: --denylist <file> edits another denylist. It prints only counts.

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { DEFAULT_DENYLIST, hashName, normalizeName } from "./guard.mjs";

const { values } = parseArgs({
  options: { denylist: { type: "string", default: DEFAULT_DENYLIST } },
});

function readHidden() {
  return new Promise((resolve) => {
    const names = [];
    let current = "";
    const prompt = () => process.stdout.write(`name ${String(names.length + 1)} (hidden, empty to finish): `);
    process.stdin.setRawMode(true);
    process.stdin.setEncoding("utf8");
    process.stdin.resume();
    prompt();
    process.stdin.on("data", (chunk) => {
      for (const ch of chunk) {
        if (ch === "\u0003") process.exit(130); // Ctrl-C
        if (ch === "\r" || ch === "\n") {
          process.stdout.write("\n");
          if (current === "") {
            process.stdin.setRawMode(false);
            process.stdin.pause();
            resolve(names);
            return;
          }
          names.push(current);
          current = "";
          prompt();
        } else if (ch === "\u007f" || ch === "\b") {
          current = current.slice(0, -1);
        } else {
          current += ch;
        }
      }
    });
  });
}

const raw = process.stdin.isTTY
  ? await readHidden()
  : readFileSync(0, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim() !== "");

const denylist = existsSync(values.denylist)
  ? JSON.parse(readFileSync(values.denylist, "utf8"))
  : { salt: randomBytes(16).toString("hex"), hashes: [] };

const hashes = new Set(denylist.hashes);
const before = hashes.size;
let refused = 0;
for (const [i, name] of raw.entries()) {
  try {
    hashes.add(hashName(denylist.salt, normalizeName(name)));
  } catch (error) {
    refused++;
    console.error(`name ${String(i + 1)} refused: ${error.message}`);
  }
}

// Sorted, so the file's order says nothing about the order names were added in.
denylist.hashes = [...hashes].sort();
writeFileSync(values.denylist, `${JSON.stringify(denylist, null, 2)}\n`);
const added = hashes.size - before;
console.log(
  `added ${String(added)}, already present ${String(raw.length - refused - added)}, ` +
    `refused ${String(refused)}; the denylist has ${String(hashes.size)} entries`,
);
if (refused > 0) process.exit(1);
