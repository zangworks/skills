// Shared code for the skill scripts: listing and hashing a skill's files, reading its
// frontmatter, finding its relative links, and checking the repo's skills, licences and plugin
// manifest against each other.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export const SKILLS_DIR = "skills";
export const UPSTREAM_JSON = "upstream.json";
export const UPSTREAM_MD = "UPSTREAM.md";
export const PLUGIN_JSON = ".claude-plugin/plugin.json";
export const MARKETPLACE_JSON = ".claude-plugin/marketplace.json";

const toPosix = (p) => p.split(sep).join("/");

// Case-insensitive, then exact: the order a vendored lock lists files in.
const byPath = (a, b) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
};

/** Every file under `dir`, as sorted paths relative to it, `/`-separated. */
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name !== ".DS_Store") out.push(toPosix(relative(dir, full)));
    }
  };
  walk(dir);
  return out.sort(byPath);
}

/** The skill folders under `root/skills`, sorted. */
export function listSkills(root) {
  const dir = join(root, SKILLS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** `{ "<path in the skill>": "<sha256 of its bytes>" }` for every file of one skill. */
export function hashSkill(root, name) {
  const dir = join(root, SKILLS_DIR, name);
  return Object.fromEntries(listFiles(dir).map((f) => [f, sha256(readFileSync(join(dir, f)))]));
}

/**
 * The `key: value` lines of a leading `---` block. Values may be quoted. Returns null when the
 * file has no frontmatter.
 */
export function parseFrontmatter(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!m) return null;
  const fields = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    let value = kv[2].trim();
    if (/^[>|][+-]?$/.test(value)) {
      // A block scalar: the value is the indented lines that follow.
      const block = [];
      while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1])) block.push(lines[++i].trim());
      value = block.filter(Boolean).join(" ");
    } else if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    fields[kv[1]] = value;
  }
  return fields;
}

/**
 * Relative link targets in Markdown: `[text](target)`, outside fenced code blocks and inline
 * code. Skips URLs, `mailto:` and in-page `#anchors`, and drops a target's own `#anchor`.
 * Returns `{ line, target }` with 1-based lines.
 */
export function findRelativeLinks(markdown) {
  const links = [];
  let fence = null;
  markdown.split(/\r?\n/).forEach((raw, i) => {
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(raw);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      return;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(raw);
    if (open) {
      fence = open[1];
      return;
    }
    const line = raw.replace(/(`+)[\s\S]*?\1/g, "");
    const re = /\]\(\s*(?:<([^>]*)>|([^\s()<>]+(?:\([^\s()]*\)[^\s()<>]*)*))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
    for (const m of line.matchAll(re)) {
      const target = m[1] ?? m[2];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
      links.push({ line: i + 1, target: target.split(/[?#]/)[0] });
    }
  });
  return links;
}

const readJson = (root, file) => JSON.parse(readFileSync(join(root, file), "utf8"));

/**
 * Checks the repo and returns a list of problems, each `{ file, line?, message }`; empty means
 * clean. Checks:
 * - every skill has a SKILL.md whose frontmatter `name` is its folder name and whose
 *   `description` is not empty;
 * - every relative link in a skill's Markdown resolves to a file in the repo;
 * - every skill in upstream.json is in skills/ and named in UPSTREAM.md, and every licence or
 *   notice file it lists exists and is named in UPSTREAM.md;
 * - the plugin manifest lists exactly the skills in skills/, and the marketplace lists the plugin.
 */
export function checkRepo(root) {
  const problems = [];
  const add = (file, message, line) => problems.push({ file, line, message });
  const skills = listSkills(root);

  for (const name of skills) {
    const skillFile = `${SKILLS_DIR}/${name}/SKILL.md`;
    if (!existsSync(join(root, skillFile))) {
      add(skillFile, "missing");
      continue;
    }
    const fm = parseFrontmatter(readFileSync(join(root, skillFile), "utf8"));
    if (!fm) add(skillFile, "no frontmatter");
    else {
      if (fm.name !== name) add(skillFile, `frontmatter name is not "${name}"`);
      if (!fm.description) add(skillFile, "frontmatter description is missing or empty");
    }
    const dir = join(root, SKILLS_DIR, name);
    for (const f of listFiles(dir).filter((f) => f.endsWith(".md"))) {
      const file = `${SKILLS_DIR}/${name}/${f}`;
      for (const { line, target } of findRelativeLinks(readFileSync(join(dir, f), "utf8"))) {
        if (!target) continue;
        let decoded;
        try {
          decoded = decodeURI(target);
        } catch {
          add(file, `link is not valid: ${target}`, line);
          continue;
        }
        const to = resolve(dirname(join(root, file)), decoded);
        const inRepo = !relative(resolve(root), to).startsWith("..");
        if (!inRepo || !existsSync(to)) add(file, `link does not resolve: ${target}`, line);
      }
    }
  }

  if (!existsSync(join(root, UPSTREAM_JSON))) add(UPSTREAM_JSON, "missing");
  else {
    const upstream = readJson(root, UPSTREAM_JSON);
    const md = existsSync(join(root, UPSTREAM_MD)) ? readFileSync(join(root, UPSTREAM_MD), "utf8") : null;
    if (md === null) add(UPSTREAM_MD, "missing");
    const named = (s) => md !== null && md.includes(s);
    const licences = [upstream.license, ...upstream.skills.flatMap((s) => s.notices ?? [])];
    for (const lic of new Set(licences)) {
      if (!lic) add(UPSTREAM_JSON, "no license file given");
      else if (!existsSync(join(root, lic))) add(UPSTREAM_JSON, `license file missing: ${lic}`);
      else if (md !== null && !named(lic)) add(UPSTREAM_MD, `does not name ${lic}`);
    }
    for (const s of upstream.skills) {
      if (!skills.includes(s.name)) add(UPSTREAM_JSON, `forked skill not in skills/: ${s.name}`);
      if (md !== null && !named(`skills/${s.name}`)) add(UPSTREAM_MD, `does not name skills/${s.name}`);
    }
  }

  if (!existsSync(join(root, PLUGIN_JSON))) add(PLUGIN_JSON, "missing");
  else {
    const plugin = readJson(root, PLUGIN_JSON);
    const listed = (plugin.skills ?? []).map((p) => p.replace(/^\.\//, "").replace(/\/$/, ""));
    const want = skills.map((n) => `${SKILLS_DIR}/${n}`);
    for (const p of want) if (!listed.includes(p)) add(PLUGIN_JSON, `does not list ${p}`);
    for (const p of listed) if (!want.includes(p)) add(PLUGIN_JSON, `lists ${p}, which is not a skill`);
    if (!existsSync(join(root, MARKETPLACE_JSON))) add(MARKETPLACE_JSON, "missing");
    else {
      const market = readJson(root, MARKETPLACE_JSON);
      if (!(market.plugins ?? []).some((p) => p.name === plugin.name)) {
        add(MARKETPLACE_JSON, `does not list the plugin "${plugin.name}"`);
      }
    }
  }

  return problems;
}

export const formatProblem = (p) => `${p.file}${p.line ? `:${p.line}` : ""}: ${p.message}`;
