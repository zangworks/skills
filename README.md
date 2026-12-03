# skills

Agent skills, installable as a Claude Code plugin.

## Install

In Claude Code:

```text
/plugin marketplace add zangworks/skills
/plugin install zangworks-skills@zangworks
```

## Skills

Most skills here are forks of [mattpocock/skills](https://github.com/mattpocock/skills).
[`UPSTREAM.md`](UPSTREAM.md) lists each one with the upstream tag, commit and path it came from,
the licences that come with them, and how to see what a newer upstream tag would change.
[`CHANGELOG.md`](CHANGELOG.md) lists every local edit to a fork, with its reason. The forks are
edited to work in an unattended run, with no user present to answer.

`npm run check` checks every skill's frontmatter and relative links, the licence notices and the
plugin manifest. CI runs it on every pull request.

## Our own skills

- **`comment-audit`** finds comments that excuse a workaround, state a rule nothing checks, restate
  the code or have gone stale, and offers the fix, test or lint to replace each. The idea comes from
  pstack's `no-comments` skill ([cursor/plugins](https://github.com/cursor/plugins), MIT); the text
  is written fresh.
- **`encode-correction`** turns a mistake that keeps coming back into a check that fails, at the
  highest level that works. The idea comes from pstack's `correct` skill
  ([cursor/plugins](https://github.com/cursor/plugins), MIT); the text is written fresh.
- **`feature-map`** writes and maintains `docs/verify/`, a map of how to launch an app, drive each
  feature and prove it works. [`examples/feature-map/`](examples/feature-map/docs/verify/README.md)
  is a map it wrote. The idea comes from pstack's `create-verification-skill` and
  `maintain-verification-skill` ([cursor/plugins](https://github.com/cursor/plugins), MIT); the text
  is written fresh.

## Leak guard

This repo is public, and a public push can't be taken back. Every pull request runs two checks
before it can merge:

- **Leak guard** (`scripts/leak-guard/`) scans each commit of a pull request, merges included (the
  files it changes, paths included, and its message), and the pull request's title, body and
  branch name, for private
  markers: tracker IDs, internal hostnames, private network addresses, links to private repos or
  tracker workspaces, home-directory paths, and denylisted names. A binary file it can't read
  fails, unless its extension is on the allow-list.
- **Secret scan** runs [gitleaks](https://github.com/gitleaks/gitleaks) over the new commits, on
  every pull request and every push to `main`.

The leak guard runs twice. The `leak-guard` job in `ci.yml` runs the pull request's own copy of
the guard and its rules, so a change to them is tested. `guard-main.yml` runs `main`'s copy and
posts the `leak-guard (main)` status on the pull request's head commit, which `main` also
requires. Changing `allow.json`, `denylist.json` or the guard in a pull request doesn't change that
copy: a change takes effect only once it is merged. So land a guard fix in its own pull request
first, then the text it lets through. One gap is left: a pull request from a branch of this repo
could add a workflow that posts the same status itself.

A failure names the file, the line and the kind of marker. It never prints the matched text, so a
public CI log can't repeat what it caught. A folder or file name that holds a marker is shown as
`…`. A marker in an earlier commit fails even if a later
commit removes it: rewrite the branch so no commit holds it.

These checks run after you push, and a pushed branch of a public repo is already public. Run the
guard before you push:

```bash
npm test                                            # the guard's own tests
node scripts/leak-guard/cli.mjs --base origin/main  # each commit not yet on main
node scripts/leak-guard/cli.mjs --all               # every tracked file
```

### Add a denylisted name

Denylisted names are committed only as salted SHA-256 hashes in
`scripts/leak-guard/denylist.json`. Add one without typing it into the shell or a file in the
repo:

```bash
node scripts/leak-guard/add-name.mjs
```

It prompts with input hidden, one name per prompt, and an empty line ends. It prints only counts.
It also reads one name per line from a file (`add-name.mjs < names.txt`); keep that file outside
the clone and delete it afterwards. Then commit `denylist.json`. Don't put the name in the commit
message, the pull request or an issue.

- A name is up to six words of letters and digits, like `acme-widgets` or `example.com`. It
  matches in any case and whatever joins its words: `acme-widgets`, `acme_widgets`,
  `acme widgets`, `AcmeWidgets` and `ci.acme-widgets.dev` all match. It doesn't match when glued
  to other letters (`xacme-widgets`).
- The salt is public, so a short or common name can be guessed from its hash. Keep such names out
  of the denylist and rely on the shape rules instead.
- Don't change the salt: every existing hash would stop matching.

### A false positive

Shape rules and their exceptions are committed in clear in `scripts/leak-guard/allow.json`:

- `trackerIds`: public identifiers that look like tracker IDs (`UTF-8`, `SHA-256`, `ADR-0007`), as
  regular expressions matched against the whole ID.
- `hostnames`: public hostnames that look internal (`host.docker.internal`).
- `publicRepos`: repos it is fine to link to. Links to any other repo of the same owners fail.
- `workspaces`: tracker workspaces it is fine to link into.
- `homeNames`: placeholder user names in example paths (`/Users/me/`).
- `binaryExtensions`: binary files allowed in the repo. Only their paths are scanned.

Files under `scripts/leak-guard/fixtures/` hold made-up leaks for the guard's tests, so their
contents are checked only against the denylist. Their paths get every rule.
