# Greeting

## What it is

The only page of the app. It shows the heading "App" and a greeting fetched from the server. `src/App.svelte` requests `GET /api/greeting` when it mounts and passes the result to `src/lib/Greeting.svelte`, which shows a loading line, the greeting, or an error. The route itself is in `server/app.ts` and answers `{"message":"Hello from the server"}`.

## How a user reaches it

Open `http://127.0.0.1:$PORT/` after Launch. No sign-in and no prior step. The running server answers every path it has no file or route for with this same page (`server/index.ts`).

## How to drive it

```sh
set -eu
: "${VERIFY_EVIDENCE_DIR:=.verify/evidence}" "${VERIFY_RUN_DIR:=.verify/run}" "${PORT:=3000}"
out="$VERIFY_EVIDENCE_DIR/greeting"
mkdir -p "$out"
status=0
curl -fsS "http://127.0.0.1:$PORT/api/greeting" >"$out/api.json" 2>"$out/api.err" \
  || { echo "failed: GET /api/greeting ($(cat "$out/api.err"))" >"$out/page.txt"; status=1; }
[ "$status" -ne 0 ] || OUT="$out" PORT="$PORT" node --input-type=module <<'EOF' || status=1
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
const { OUT, PORT } = process.env;
const browser = await chromium.launch();
const page = await browser.newPage();
const seen = [];
try {
  await page.goto(`http://127.0.0.1:${PORT}/`);
  const heading = page.getByRole("heading", { name: "App" });
  await heading.waitFor({ timeout: 10_000 });
  seen.push(`heading: ${await heading.textContent()}`);
  const greeting = page.getByTestId("greeting");
  await greeting.waitFor({ timeout: 10_000 });
  const text = (await greeting.textContent())?.trim();
  const alerts = await page.getByRole("alert").count();
  seen.push(`greeting: ${text}`, `alerts: ${alerts}`);
  if (text !== "Hello from the server" || alerts !== 0) throw new Error("unexpected end state");
} catch (error) {
  seen.push(`failed: ${error.message.split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await page.screenshot({ path: `${OUT}/page.png`, fullPage: true });
  writeFileSync(`${OUT}/page.txt`, seen.join("\n") + "\n");
  await browser.close();
}
EOF
cp "$VERIFY_RUN_DIR/server.log" "$out/server.log" 2>/dev/null || echo "no server log in $VERIFY_RUN_DIR" >"$out/server.log"
grep -qx '{"message":"Hello from the server"}' "$out/api.json" || status=1
if [ "$status" -ne 0 ]; then echo "greeting: end state not observed; see $out/page.txt"; exit 1; fi
echo "greeting: end state observed; evidence in $out"
```

## End state

- The heading "App" is visible.
- The element with test ID `greeting` reads exactly `Hello from the server`.
- No element with role `alert` is on the page.
- `GET /api/greeting` answers `{"message":"Hello from the server"}`.

## Gotchas

- The greeting arrives after the page mounts. Until then the page shows `Loading…` (`aria-busy="true"`), so wait for the `greeting` test ID rather than reading the page right after load.
- When the request fails or answers with an error status, the page shows "The greeting couldn't be loaded." with role `alert`. A healthy instance cannot be made to show it; the story `Failed` in `src/lib/Greeting.stories.ts` covers that state instead.
- A wrong URL still looks like success. The running server answers unknown paths, including `/api/nothing` and missing files under `/assets/`, with the page and status 200. Only `createApp()` on its own answers 404, which is what `server/app.test.ts` tests. Assert on the greeting text, never on a 200 status.
