import { strict as assert } from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { KIND_TEXT, formatFinding, hashName, loadRules, normalizeName, readText, scan, scanFile } from "./guard.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const fixture = (name) => join(here, "fixtures", name);
const read = (name) => readFileSync(fixture(name), "utf8");
const testDenylist = fixture("test-denylist.json");
const rules = loadRules({ denylistPath: testDenylist });

const kinds = (name) => scan(`fixtures/${name}`, read(name), rules).map((f) => f.kind);

// The value each leaking fixture holds, kept in fixtures/ so no other file of the repo holds it.
const leaked = JSON.parse(read("leaked.json"));
const textFixtures = Object.keys(leaked).filter((name) => name.endsWith(".md"));

describe("scan", () => {
  it("passes a clean skill, near misses included", () => {
    assert.deepEqual(kinds("clean-skill.md"), []);
  });

  it("passes a versioned package URL after a slash", () => {
    const url = "https://registry.npmjs.org/fastq/-/fastq-1.20.1.tgz\n";
    assert.deepEqual(scan("package-lock.json", url, rules), []);
  });

  it("passes an upstream credit line that is on the allow-list", () => {
    assert.deepEqual(kinds("upstream-credit.md"), []);
  });

  it("fails a tracker ID", () => {
    assert.deepEqual(kinds("tracker-id.md"), ["tracker-id"]);
  });

  it("fails a tracker ID glued to other text, in a branch name, or with a look-alike dash", () => {
    assert.deepEqual(kinds("tracker-id-variants.md"), Array(5).fill("tracker-id"));
  });

  it("fails an internal hostname, at the end of a sentence too", () => {
    assert.deepEqual(kinds("hostname.md"), ["internal-hostname"]);
  });

  it("fails a private network address", () => {
    assert.deepEqual(kinds("private-ip.md"), ["private-ip"]);
  });

  it("fails a link to a repo that is not public", () => {
    assert.deepEqual(kinds("private-repo-link.md"), ["private-repo-link"]);
  });

  it("fails a link into a tracker workspace", () => {
    assert.ok(kinds("workspace-link.md").includes("workspace-link"));
  });

  it("fails a home-directory path with a user name", () => {
    assert.deepEqual(kinds("home-path.md"), ["home-path"]);
  });

  it("fails a denylisted name in any case, inside a longer hostname", () => {
    assert.deepEqual(kinds("denylisted-name.md"), ["denylisted-name"]);
  });

  it("fails fullwidth letters, a VPN-mesh address and a home path with no trailing slash", () => {
    assert.deepEqual(kinds("normalised-variants.md"), ["tracker-id", "private-ip", "home-path"]);
  });

  it("fails a denylisted name whatever joins its words", () => {
    assert.deepEqual(kinds("name-variants.md"), Array(6).fill("denylisted-name"));
  });

  it("reports the line and column of each finding", () => {
    const [finding] = scan("fixtures/hostname.md", read("hostname.md"), rules);
    assert.equal(finding.line, 3);
    assert.equal(finding.column, read("hostname.md").split("\n")[2].indexOf("builder") + 1);
  });

  it("scans the file path as well as the contents", () => {
    const findings = scan("skills/acme-widgets/SKILL.md", "nothing here\n", rules);
    assert.deepEqual(
      findings.map((f) => [f.kind, f.line]),
      [["denylisted-name", 0]],
    );
  });

  it("masks the part of a path that holds a marker", () => {
    const findings = scan("skills/acme-widgets/SKILL.md", `${leaked["tracker-id.md"]}\n`, rules);
    const out = findings.map(formatFinding);
    assert.deepEqual(out, [
      "skills/…/SKILL.md: in the name: denylisted name",
      `skills/…/SKILL.md:1:1: ${KIND_TEXT["tracker-id"]}`,
    ]);
  });

  it("does not repeat the matched value in its output", () => {
    for (const name of textFixtures) {
      for (const finding of scan(`fixtures/${name}`, read(name), rules)) {
        const text = formatFinding(finding) + JSON.stringify(finding);
        assert.ok(!text.toLowerCase().includes(leaked[name].toLowerCase()), `${name} leaked its value`);
      }
    }
  });
});

describe("scanFile", () => {
  const bytes = (name) => readFileSync(fixture(name));

  it("reads UTF-16 text with a byte-order mark", () => {
    assert.match(readText(bytes("utf16-tracker-id.md")), /^Fixed in/);
    const found = scanFile("docs/notes.md", bytes("utf16-tracker-id.md"), rules);
    assert.deepEqual(
      found.map((f) => f.kind),
      ["tracker-id"],
    );
  });

  it("fails a binary file it can't read, unless its extension is allowed", () => {
    assert.deepEqual(
      scanFile("assets/blob.bin", bytes("blob.bin"), rules).map((f) => f.kind),
      ["binary-file"],
    );
    assert.deepEqual(scanFile("assets/pixel.png", bytes("pixel.png"), rules), []);
  });

  it("still scans a binary file's path", () => {
    const found = scanFile("assets/acme-widgets.png", bytes("pixel.png"), rules);
    assert.deepEqual(
      found.map((f) => f.kind),
      ["denylisted-name"],
    );
  });

  it("checks the fixtures folder's contents against the denylist only, and its paths fully", () => {
    const dir = "scripts/leak-guard/fixtures/";
    assert.deepEqual(scanFile(`${dir}tracker-id.md`, bytes("tracker-id.md"), rules), []);
    assert.deepEqual(scanFile(`${dir}blob.bin`, bytes("blob.bin"), rules), []);
    assert.deepEqual(
      scanFile(`${dir}denylisted-name.md`, bytes("denylisted-name.md"), rules).map((f) => f.kind),
      ["denylisted-name"],
    );
    const pathLeak = `${dir}${leaked["hostname.md"]}/notes.md`;
    assert.deepEqual(
      scanFile(pathLeak, Buffer.from("x"), rules).map((f) => [f.kind, f.line]),
      [["internal-hostname", 0]],
    );
  });
});

describe("names", () => {
  it("joins a name's words whatever separates them", () => {
    assert.equal(normalizeName("  Acme-Widgets.COM \n"), "acmewidgetscom");
    assert.equal(normalizeName("acme widgets"), normalizeName("AcmeWidgets"));
    assert.equal(normalizeName("acme_widgets"), "acmewidgets");
  });

  it("refuses a name with no letters or digits", () => {
    assert.throws(() => normalizeName(""), /letters or digits/);
    assert.throws(() => normalizeName("--"), /letters or digits/);
  });

  it("hashes with the salt", () => {
    assert.notEqual(hashName("a", "acme"), hashName("b", "acme"));
    assert.match(hashName("a", "acme"), /^[0-9a-f]{64}$/);
  });
});

describe("cli", () => {
  const cli = join(here, "cli.mjs");
  const run = (args, options = {}) =>
    spawnSync(process.execPath, [cli, "--denylist", testDenylist, ...args], { encoding: "utf8", ...options });
  const assertNoValues = (out) => {
    for (const value of Object.values(leaked)) {
      assert.ok(!out.toLowerCase().includes(value.toLowerCase()), `output leaked ${value}`);
    }
  };

  // Copies fixtures out of the repo, so they are scanned as ordinary files.
  const copies = (...names) => {
    const dir = mkdtempSync(join(tmpdir(), "leak-guard-"));
    return names.map((name) => {
      copyFileSync(fixture(name), join(dir, name));
      return join(dir, name);
    });
  };

  it("exits 0 on clean files", () => {
    const result = run(copies("clean-skill.md", "upstream-credit.md", "pixel.png"));
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it("exits 1 on leaks and prints file, line and kind but no value", () => {
    const result = run(copies(...textFixtures, "blob.bin"));
    assert.equal(result.status, 1);
    const out = result.stdout + result.stderr;
    assert.match(out, /hostname\.md:3:\d+: internal hostname/);
    assert.match(out, /blob\.bin: in the name: binary file/);
    assertNoValues(out);
  });

  it("--base scans every commit, merges included, its message, and the pull request's text", () => {
    const repo = mkdtempSync(join(tmpdir(), "leak-guard-repo-"));
    const g = (...args) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, stdio: "pipe" });
    g("init", "-q", "-b", "main");
    writeFileSync(join(repo, "README.md"), "hello\n");
    g("add", ".");
    g("commit", "-q", "-m", "start");
    // A leak added in one commit and removed in the next still fails.
    copyFileSync(fixture("hostname.md"), join(repo, "notes.md"));
    g("add", ".");
    g("commit", "-q", "-m", `notes for ${leaked["tracker-id.md"]}`);
    writeFileSync(join(repo, "notes.md"), "nothing\n");
    g("add", ".");
    g("commit", "-q", "-m", "tidy");
    // A leak that only a merge commit brings in still fails.
    g("checkout", "-q", "-b", "side", "main~2");
    writeFileSync(join(repo, "side.md"), "side\n");
    g("add", ".");
    g("commit", "-q", "-m", "side");
    g("checkout", "-q", "main");
    g("merge", "-q", "--no-ff", "--no-commit", "side");
    copyFileSync(fixture("private-ip.md"), join(repo, "merged.md"));
    g("add", ".");
    g("commit", "-q", "-m", "merge side");

    const result = run(["--base", "main~3"], {
      cwd: repo,
      env: {
        ...process.env,
        PR_TITLE: "fine",
        PR_BODY: `see ${leaked["workspace-link.md"]}/issue/x`,
        PR_HEAD_REF: `fix/${leaked["tracker-id.md"]}`,
      },
    });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    const out = result.stdout;
    assert.match(out, /notes\.md:3:\d+ \(in commit [0-9a-f]{12}\): internal hostname/);
    assert.match(out, /commit message:1:\d+ \(in commit [0-9a-f]{12}\): tracker ID/);
    assert.match(out, /merged\.md:1:\d+ \(in commit [0-9a-f]{12}\): private network address/);
    assert.match(out, /pull request body:1:\d+: link into a tracker workspace/);
    assert.match(out, /branch name:1:\d+: tracker ID/);
    assert.doesNotMatch(out, /pull request title/);
    assertNoValues(out);
  });

  it("--head scans a branch other than the one checked out", () => {
    const repo = mkdtempSync(join(tmpdir(), "leak-guard-repo-"));
    const g = (...args) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, stdio: "pipe" });
    g("init", "-q", "-b", "main");
    writeFileSync(join(repo, "README.md"), "hello\n");
    g("add", ".");
    g("commit", "-q", "-m", "start");
    g("checkout", "-q", "-b", "pr");
    copyFileSync(fixture("hostname.md"), join(repo, "notes.md"));
    g("add", ".");
    g("commit", "-q", "-m", "notes");
    g("checkout", "-q", "main");

    assert.equal(run(["--base", "main"], { cwd: repo }).status, 0);
    const result = run(["--base", "main", "--head", "pr"], { cwd: repo });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /notes\.md:3:\d+ \(in commit [0-9a-f]{12}\): internal hostname/);
  });

  it("add-name appends a hash and never prints the name", () => {
    const dir = mkdtempSync(join(tmpdir(), "leak-guard-"));
    const denylist = join(dir, "denylist.json");
    writeFileSync(denylist, JSON.stringify({ salt: "s", hashes: [] }));
    const add = join(here, "add-name.mjs");
    const out = execFileSync(process.execPath, [add, "--denylist", denylist], {
      input: "Hidden-Name\nhidden_name\n",
      encoding: "utf8",
    });
    assert.ok(!out.toLowerCase().includes("hidden"));
    const saved = JSON.parse(readFileSync(denylist, "utf8"));
    assert.deepEqual(saved.hashes, [hashName("s", "hiddenname")]);
    const scanned = scan("x.md", "see Hidden Name\n", loadRules({ denylistPath: denylist }));
    assert.deepEqual(
      scanned.map((f) => f.kind),
      ["denylisted-name"],
    );
  });
});
