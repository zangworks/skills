import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, test } from "node:test";

import { checkRepo, findRelativeLinks, hashSkill, parseFrontmatter, sha256 } from "./lib.mjs";

describe("parseFrontmatter", () => {
  test("reads plain and quoted values", () => {
    const fm = parseFrontmatter('---\nname: tdd\ndescription: "Use when: testing."\n---\n# Body\n');
    assert.deepEqual(fm, { name: "tdd", description: "Use when: testing." });
  });

  test("reads a block scalar, drops a trailing comment, and allows a BOM", () => {
    const fm = parseFrontmatter("\uFEFF---\nname: a # the name\ndescription: >\n  Folded\n  text.\n---\n");
    assert.deepEqual(fm, { name: "a", description: "Folded text." });
  });

  test("returns null without a leading block", () => {
    assert.equal(parseFrontmatter("# Title\n---\nname: x\n---\n"), null);
  });
});

describe("findRelativeLinks", () => {
  test("finds relative targets and drops their anchors", () => {
    const md = "See [a](./A.md) and [b](sub/B.md#part).\n";
    assert.deepEqual(findRelativeLinks(md), [
      { line: 1, target: "./A.md" },
      { line: 1, target: "sub/B.md" },
    ]);
  });

  test("skips URLs, mailto and in-page anchors", () => {
    const md = "[u](https://example.com) [m](mailto:a@example.com) [h](#top)\n";
    assert.deepEqual(findRelativeLinks(md), []);
  });

  test("reads titles, angle-bracket targets and parentheses in a target; drops a query", () => {
    const md = "[a](./a.md 'T') [b](<my file.md>) [c](./c(1).md) [d](./d.md?x=1) [e](./e.md (T))\n";
    assert.deepEqual(findRelativeLinks(md).map((l) => l.target), ["./a.md", "my file.md", "./c(1).md", "./d.md", "./e.md"]);
  });

  test("a fence line with an info string does not close a fence", () => {
    const md = ["```md", "```js", "[x](./in-fence.md)", "```", "[y](./after.md)"].join("\n");
    assert.deepEqual(findRelativeLinks(md), [{ line: 5, target: "./after.md" }]);
  });

  test("skips fenced code and inline code", () => {
    const md = ["```md", "[x](./missing.md)", "```", "`[y](./missing.md)` [z](./Z.md)", "~~~", "[w](w.md)", "~~~"].join("\n");
    assert.deepEqual(findRelativeLinks(md), [{ line: 4, target: "./Z.md" }]);
  });
});

describe("hashSkill", () => {
  let root;
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test("hashes every file, nested ones included, by path, in case-insensitive order", () => {
    root = mkdtempSync(join(tmpdir(), "skills-"));
    write(root, "skills/s/SKILL.md", "a");
    write(root, "skills/s/agents/x.yaml", "b");
    write(root, "skills/s/.DS_Store", "c");
    const hashes = hashSkill(root, "s");
    assert.deepEqual(hashes, { "agents/x.yaml": sha256("b"), "SKILL.md": sha256("a") });
    assert.deepEqual(Object.keys(hashes), ["agents/x.yaml", "SKILL.md"]);
  });
});

describe("checkRepo", () => {
  let root;
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const messages = () => checkRepo(root).map((p) => `${p.file}: ${p.message}`);

  // A clean repo with one forked skill, to break one piece at a time.
  const setUp = () => {
    root = mkdtempSync(join(tmpdir(), "skills-"));
    write(root, "skills/a/SKILL.md", "---\nname: a\ndescription: Does a.\n---\nSee [more](MORE.md).\n");
    write(root, "skills/a/MORE.md", "more\n");
    write(root, "licenses/up.MIT.txt", "MIT\n");
    write(root, "licenses/other.NOTICE.txt", "notice\n");
    writeJson(root, "upstream.json", {
      repo: "o/r", tag: "v1", commit: "c", license: "licenses/up.MIT.txt",
      skills: [{ name: "a", path: "skills/a", notices: ["licenses/other.NOTICE.txt"] }],
    });
    write(root, "UPSTREAM.md", "skills/a licenses/up.MIT.txt licenses/other.NOTICE.txt\n");
    writeJson(root, ".claude-plugin/plugin.json", { name: "p", skills: ["./skills/a"] });
    writeJson(root, ".claude-plugin/marketplace.json", { name: "m", plugins: [{ name: "p", source: "./" }] });
  };

  test("a consistent repo is clean", () => {
    setUp();
    assert.deepEqual(messages(), []);
  });

  test("flags a frontmatter name that is not the folder name, and an empty description", () => {
    setUp();
    write(root, "skills/a/SKILL.md", "---\nname: b\ndescription:\n---\n");
    assert.deepEqual(messages(), [
      'skills/a/SKILL.md: frontmatter name is not "a"',
      "skills/a/SKILL.md: frontmatter description is missing or empty",
    ]);
  });

  test("flags a skill with no SKILL.md, or no frontmatter", () => {
    setUp();
    write(root, "skills/b/README.md", "x\n");
    write(root, "skills/a/SKILL.md", "# a\n");
    const got = messages();
    assert.ok(got.includes("skills/a/SKILL.md: no frontmatter"));
    assert.ok(got.includes("skills/b/SKILL.md: missing"));
  });

  test("flags a relative link that does not resolve, or leaves the repo", () => {
    setUp();
    // The target outside the repo exists, so only the in-repo rule can catch it.
    const outside = `${root}-outside.md`;
    writeFileSync(outside, "x\n");
    try {
      write(root, "skills/a/MORE.md", `[x](GONE.md) [y](../../../${outside.split("/").pop()}) [ok](./SKILL.md) [z](100%.md)\n`);
      assert.deepEqual(checkRepo(root).map((p) => `${p.file}:${p.line}: ${p.message}`), [
        "skills/a/MORE.md:1: link does not resolve: GONE.md",
        `skills/a/MORE.md:1: link does not resolve: ../../../${outside.split("/").pop()}`,
        "skills/a/MORE.md:1: link is not valid: 100%.md",
      ]);
    } finally {
      rmSync(outside, { force: true });
    }
  });

  test("flags a missing licence or notice file, and one UPSTREAM.md doesn't name", () => {
    setUp();
    rmSync(join(root, "licenses/other.NOTICE.txt"));
    write(root, "UPSTREAM.md", "skills/a\n");
    assert.deepEqual(messages(), [
      "UPSTREAM.md: does not name licenses/up.MIT.txt",
      "upstream.json: license file missing: licenses/other.NOTICE.txt",
    ]);
  });

  test("flags a forked skill that is missing, or not named in UPSTREAM.md", () => {
    setUp();
    writeJson(root, "upstream.json", {
      repo: "o/r", tag: "v1", commit: "c", license: "licenses/up.MIT.txt",
      skills: [{ name: "a", path: "skills/a" }, { name: "gone", path: "skills/gone" }],
    });
    assert.deepEqual(messages(), [
      "upstream.json: forked skill not in skills/: gone",
      "UPSTREAM.md: does not name skills/gone",
    ]);
  });

  test("flags a plugin manifest that differs from skills/, and a marketplace without it", () => {
    setUp();
    write(root, "skills/b/SKILL.md", "---\nname: b\ndescription: Does b.\n---\n");
    writeJson(root, ".claude-plugin/plugin.json", { name: "p", skills: ["./skills/a", "./skills/c"] });
    writeJson(root, ".claude-plugin/marketplace.json", { name: "m", plugins: [] });
    assert.deepEqual(messages(), [
      ".claude-plugin/plugin.json: does not list skills/b",
      ".claude-plugin/plugin.json: lists skills/c, which is not a skill",
      '.claude-plugin/marketplace.json: does not list the plugin "p"',
    ]);
  });
});

function write(root, file, text) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

function writeJson(root, file, value) {
  write(root, file, `${JSON.stringify(value, null, 2)}\n`);
}
