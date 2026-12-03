// The leak guard: finds private markers in text before it is published.
//
// Two kinds of rule:
// - Shape rules (tracker IDs, internal hostnames, private addresses, links to private repos or
//   tracker workspaces, home-directory paths) are regular expressions, committed in clear.
// - Denylisted names are committed only as salted SHA-256 hashes in denylist.json. The scanner
//   hashes every run of words in the text and compares, so the names never appear in the repo.
//
// A finding records where it is and what kind of marker matched, never the matched text, so a
// failing CI log can't leak the value it caught. A path that holds a marker is shown with that
// part replaced by `…`.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
export const DEFAULT_DENYLIST = `${here}denylist.json`;
export const DEFAULT_ALLOW = `${here}allow.json`;

/**
 * Folders whose files hold made-up leaks on purpose, for the guard's own tests. Their paths are
 * scanned like any other, and their contents only against the denylist.
 */
export const EXEMPT_DIRS = ["scripts/leak-guard/fixtures/"];

/** The most words a denylisted name may have (`acme-widgets.com` has 3). */
const MAX_NAME_PARTS = 6;

export const KIND_TEXT = {
  "tracker-id": "tracker ID (if it is a public identifier, add its pattern to allow.json)",
  "internal-hostname": "internal hostname",
  "private-ip": "private network address",
  "private-repo-link": "link to a repo that is not public",
  "workspace-link": "link into a tracker workspace",
  "home-path": "home-directory path with a user name",
  "denylisted-name": "denylisted name",
  "binary-file": "binary file the guard can't read (allow.json's binaryExtensions lists the ones it accepts)",
};

// Characters that hide inside a word, and dashes that look like a hyphen.
const INVISIBLE = /[­​-‏⁠﻿]/g;
const DASHES = /[‐-―−﹘﹣－]/g;

const TRACKER_ID = /(?<![A-Za-z0-9])[A-Z]{2,5}-\d+(?!\d)/g;
// A lowercase ID right after a slash, as in a branch name: two to five letters, a dash, digits.
// One followed by a dot and more (a file extension, a version in an npm URL) is not one.
const BRANCH_TRACKER_ID = /(?<=\/)[a-z]{2,5}-\d+(?!\d|\.\w)/g;
const INTERNAL_HOST =
  /(?<![\w.-])(?:[a-z0-9-]+\.)+(?:ts\.net|internal|local|lan|home\.arpa)(?![\w-]|\.[\w-])/gi;
// 10/8, 172.16/12 and 192.168/16, and 100.64/10 (carrier-grade NAT, which VPN meshes use).
const PRIVATE_IP =
  /(?<![\d.])(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d{1,3}\.\d{1,3}(?![\d]|\.\d)/g;
const REPO_LINK = /(?<![\w.-])([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/g;
const WORKSPACE_LINK =
  /linear\.app\/([a-z0-9-]+)\/(?:issue|issues|project|projects|team|view|document|initiative|initiatives|settings|inbox|my-issues|customers|review|reviews)\b/gi;
// A user name after /Users/ or /home/, followed by another slash or the end of the path.
const HOME_PATH = /[\\/](?:Users|home)[\\/]([A-Za-z0-9._-]+)(?=[\\/\s"'`)\]>,;:]|$)/g;

// Words: letters and digits, split again where lowercase meets uppercase (CamelCase).
const WORD = /[A-Za-z0-9]+/g;
const CAMEL_BOUNDARY = /(?<=[a-z])(?=[A-Z])/;
// What may sit between two words of one name: nothing, or separators and spaces.
const JOINER = /^[-._\s]*$/;

// Folds look-alike letters (fullwidth, ligatures) to plain ones, drops invisible characters and
// turns look-alike dashes into hyphens.
function clean(text) {
  return text.normalize("NFKC").replace(INVISIBLE, "").replace(DASHES, "-");
}

function words(text) {
  const out = [];
  for (const m of text.matchAll(WORD)) {
    let offset = m.index;
    for (const part of m[0].split(CAMEL_BOUNDARY)) {
      out.push({ text: part.toLowerCase(), start: offset, end: offset + part.length });
      offset += part.length;
    }
  }
  return out;
}

/**
 * A name's canonical form: its words, lowercase, joined with nothing. `Acme-Widgets`,
 * `acme_widgets`, `acme widgets` and `AcmeWidgets` are all `acmewidgets`.
 */
export function normalizeName(name) {
  const parts = words(clean(String(name)));
  if (parts.length === 0 || parts.length > MAX_NAME_PARTS) {
    throw new Error(
      `a denylisted name must hold letters or digits, in at most ${String(MAX_NAME_PARTS)} words`,
    );
  }
  return parts.map((p) => p.text).join("");
}

export function hashName(salt, name) {
  return createHash("sha256").update(`${salt}\0${name}`).digest("hex");
}

/** Loads the allow-list and a denylist. Paths default to the committed files. */
export function loadRules({ denylistPath = DEFAULT_DENYLIST, allowPath = DEFAULT_ALLOW } = {}) {
  const allow = JSON.parse(readFileSync(allowPath, "utf8"));
  const denylist = JSON.parse(readFileSync(denylistPath, "utf8"));
  const publicRepos = new Set(allow.publicRepos.map((r) => r.toLowerCase()));
  return {
    trackerIds: allow.trackerIds.map((p) => new RegExp(`^(?:${p})$`)),
    homeNames: new Set(allow.homeNames.map((n) => n.toLowerCase())),
    publicRepos,
    repoOwners: new Set([...publicRepos].map((r) => r.split("/")[0])),
    workspaces: new Set(allow.workspaces.map((w) => w.toLowerCase())),
    binaryExtensions: new Set(allow.binaryExtensions.map((e) => e.toLowerCase())),
    hostnames: new Set(allow.hostnames.map((h) => h.toLowerCase())),
    salt: denylist.salt,
    hashes: new Set(denylist.hashes),
  };
}

/** Every run of adjacent words that a denylisted name could be, with its column. */
function* nameCandidates(line) {
  const parts = words(line);
  for (let i = 0; i < parts.length; i++) {
    let joined = "";
    for (let j = i; j < parts.length && j - i < MAX_NAME_PARTS; j++) {
      if (j > i && !JOINER.test(line.slice(parts[j - 1].end, parts[j].start))) break;
      joined += parts[j].text;
      yield { text: joined, index: parts[i].start, end: parts[j].end };
    }
  }
}

function shapeFindings(line, rules) {
  const found = [];
  const add = (kind, m) => found.push({ kind, column: m.index + 1, length: m[0].length });
  const allowedId = (id) => rules.trackerIds.some((re) => re.test(id.toUpperCase()));

  for (const m of line.matchAll(TRACKER_ID)) if (!allowedId(m[0])) add("tracker-id", m);
  for (const m of line.matchAll(BRANCH_TRACKER_ID)) if (!allowedId(m[0])) add("tracker-id", m);
  for (const m of line.matchAll(INTERNAL_HOST)) {
    if (!rules.hostnames.has(m[0].toLowerCase())) add("internal-hostname", m);
  }
  for (const m of line.matchAll(PRIVATE_IP)) add("private-ip", m);
  for (const m of line.matchAll(REPO_LINK)) {
    const owner = m[1].toLowerCase();
    const repo = m[2].toLowerCase().replace(/\.+$/, "").replace(/\.git$/, "");
    if (rules.repoOwners.has(owner) && !rules.publicRepos.has(`${owner}/${repo}`)) {
      add("private-repo-link", m);
    }
  }
  for (const m of line.matchAll(WORKSPACE_LINK)) {
    if (!rules.workspaces.has(m[1].toLowerCase())) add("workspace-link", m);
  }
  for (const m of line.matchAll(HOME_PATH)) {
    if (!rules.homeNames.has(m[1].toLowerCase())) add("home-path", m);
  }
  return found;
}

function nameFindings(line, rules) {
  const found = [];
  if (rules.hashes.size === 0) return found;
  const seen = new Set();
  for (const c of nameCandidates(line)) {
    if (seen.has(c.index)) continue;
    if (rules.hashes.has(hashName(rules.salt, c.text))) {
      seen.add(c.index);
      found.push({ kind: "denylisted-name", column: c.index + 1, length: c.end - c.index });
    }
  }
  return found;
}

function scanLine(rawLine, rules, namesOnly) {
  // Columns count from the cleaned line.
  const line = clean(rawLine);
  return [...(namesOnly ? [] : shapeFindings(line, rules)), ...nameFindings(line, rules)];
}

/**
 * The path as output may show it: every folder or file name that holds a marker becomes `…`, so
 * a marker in a path is reported without being printed.
 */
export function displayPath(path, rules) {
  const marks = scanLine(path, rules, false);
  if (marks.length === 0) return path;
  const line = clean(path);
  let start = 0;
  return line
    .split("/")
    .map((segment) => {
      const end = start + segment.length;
      const hit = marks.some((m) => m.column - 1 < end && m.column - 1 + m.length > start);
      start = end + 1;
      return hit ? "…" : segment;
    })
    .join("/");
}

/**
 * Scans a path and some text. Returns findings with the path, the line (0 for the path itself),
 * the column and the kind, and never the matched text. With `namesOnly`, the text is checked
 * only against the denylist; the path always gets every rule.
 */
export function scan(path, text, rules, { namesOnly = false } = {}) {
  const shown = displayPath(path, rules);
  const finding = (line, { kind, column }) => ({ path: shown, line, column, kind });
  const findings = scanLine(path, rules, false).map((f) => finding(0, f));
  text.split(/\r\n|\r|\n/).forEach((line, i) => {
    for (const f of scanLine(line, rules, namesOnly)) findings.push(finding(i + 1, f));
  });
  return findings;
}

/** A file's text, or null when it is binary. Reads UTF-8 and UTF-16 with a byte-order mark. */
export function readText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  if (bytes.includes(0)) return null;
  return new TextDecoder("utf-8").decode(bytes);
}

/** Scans one file of the repo, from its path relative to the repo root and its bytes. */
export function scanFile(path, bytes, rules) {
  const text = readText(bytes);
  // A fixture's contents are made-up leaks, so only its path gets every rule.
  const fixture = EXEMPT_DIRS.some((d) => path.startsWith(d));
  if (text === null) {
    const findings = scan(path, "", rules);
    if (!fixture && !rules.binaryExtensions.has(extname(path).toLowerCase())) {
      findings.push({ path: displayPath(path, rules), line: 0, column: 1, kind: "binary-file" });
    }
    return findings;
  }
  return scan(path, text, rules, { namesOnly: fixture });
}

export function formatFinding({ path, line, column, kind, commit }) {
  const at = commit ? ` (in commit ${commit})` : "";
  const where = line === 0 ? `${path}${at}: in the name` : `${path}:${String(line)}:${String(column)}${at}`;
  return `${where}: ${KIND_TEXT[kind]}`;
}
