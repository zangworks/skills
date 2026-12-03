---
name: clean-example
description: A skill with nothing private in it. Used to show the leak guard passes clean text.
---

# Clean example

Read the input as UTF-8 and hash it with SHA-256. Dates use ISO-8601.

Keep local settings in `.env.local` or `mise.local.toml`. This needs pnpm 10.13.0 or later.

Install it from https://github.com/zangworks/skills, and see https://linear.app/docs for the tracker.

Work in `/Users/me/project` or `/home/runner/work`, and reach the dev server at 127.0.0.1.

Released under the BSD-3-Clause or MIT licence; tested with GPT-5.

See docs/adr-0007.md for a step-by-step guide, or ask at example.com.

Each step has a page under references/, like references/step-1.md.

Encrypt with AES-256 over TLS-1.3. From a container, reach the host at host.docker.internal.
