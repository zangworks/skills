# Verify App

<!-- feature-map: 1 -->

One Node process (`server/index.ts`) serves the Svelte page built into `dist/` and the JSON route `GET /api/greeting` (`server/app.ts`).

## Launch

| Variable              | Default            | Meaning                                                    |
| --------------------- | ------------------ | ---------------------------------------------------------- |
| `VERIFY_RUN_DIR`      | `.verify/run`      | The instance's PID file and server log                     |
| `VERIFY_EVIDENCE_DIR` | `.verify/evidence` | Where drives write evidence                                |
| `PORT`                | `3000`             | The port the server listens on (read by `server/index.ts`) |

```sh
set -eu
: "${VERIFY_RUN_DIR:=.verify/run}" "${PORT:=3000}"
holder=$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null || true)
if [ -n "$holder" ]; then echo "port $PORT is already held by PID $holder; set PORT to a free port"; exit 1; fi
if [ -e "$VERIFY_RUN_DIR" ]; then echo "$VERIFY_RUN_DIR already exists; run Cleanup first"; exit 1; fi
mkdir -p "$VERIFY_RUN_DIR"
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm build
HOST=127.0.0.1 PORT="$PORT" node server/index.ts >"$VERIFY_RUN_DIR/server.log" 2>&1 &
echo $! >>"$VERIFY_RUN_DIR/pids"
i=0
until curl -fsS "http://127.0.0.1:$PORT/api/greeting" 2>/dev/null | grep -q '"message"' \
  && curl -fsS "http://127.0.0.1:$PORT/" 2>/dev/null | grep -q 'src="/assets/'; do
  i=$((i + 1))
  if [ "$i" -ge 30 ]; then echo "not usable after 30s"; tail -n 20 "$VERIFY_RUN_DIR/server.log"; exit 1; fi
  sleep 1
done
echo "usable at http://127.0.0.1:$PORT/ (PID $(tail -n 1 "$VERIFY_RUN_DIR/pids"))"
```

The app keeps no state: no database, no files written at run time, no migrations or seed data (`server/` holds only the route and the static server). The data directory is therefore empty, and a fresh launch is the build plus the server.

**Usable** means both halves answer: the API returns its JSON, and `/` serves the built page with its `/assets/` script. The API alone is not enough: without `dist/`, the server still answers `/api/greeting` while every page request fails with 404. The block starts `node server/index.ts` directly, not `pnpm start`, so the recorded PID is the server itself. Launch, Check and Cleanup need `curl` and `lsof` on the PATH.

## Check

```sh
: "${VERIFY_RUN_DIR:=.verify/run}" "${PORT:=3000}"
[ -s "$VERIFY_RUN_DIR/pids" ] || { echo "no instance: $VERIFY_RUN_DIR/pids is missing"; exit 1; }
pid=$(tail -n 1 "$VERIFY_RUN_DIR/pids")
kill -0 "$pid" 2>/dev/null || { echo "server PID $pid is not running"; exit 1; }
lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | grep -qx "$pid" || { echo "port $PORT is not held by PID $pid"; exit 1; }
curl -fs "http://127.0.0.1:$PORT/api/greeting" | grep -q '"message"' || { echo "GET /api/greeting gave no message"; exit 1; }
curl -fs "http://127.0.0.1:$PORT/" | cmp -s - dist/index.html || { echo "GET / does not serve the current dist/index.html"; exit 1; }
echo "ok: PID $pid serves the current build on http://127.0.0.1:$PORT/"
```

## Drive

The harness is Playwright's library (`playwright`, pinned in `package.json`) driving headless Chromium from a Node script run at the repo root. Launch installs the browser. The repo's end-to-end suite (`pnpm test:e2e`) launches a separate server on port 4173 from `playwright.config.ts`, so it cannot drive an instance started by Launch; the drive blocks here use the library directly.

| Handle                                  | What it is                                     | Defined in                |
| --------------------------------------- | ---------------------------------------------- | ------------------------- |
| `getByRole("heading", { name: "App" })` | The page heading, present once the page mounts | `src/App.svelte`          |
| `getByTestId("greeting")`               | The greeting text after it loads               | `src/lib/Greeting.svelte` |
| `getByRole("alert")`                    | The message shown when the greeting fails      | `src/lib/Greeting.svelte` |
| `[aria-busy="true"]`                    | The loading placeholder                        | `src/lib/Greeting.svelte` |
| `GET /api/greeting`                     | The JSON route the page reads                  | `server/app.ts`           |

## Evidence

Each drive writes to `$VERIFY_EVIDENCE_DIR/<slug>/`:

- `page.png`: a full-page screenshot of the end state;
- `page.txt`: the text read from the handles the drive asserts on;
- `api.json`: a separate `curl` of the route the page reads, so a failure shows whether the server or the page broke;
- `api.err`: what `curl` printed, empty when the request succeeded;
- `server.log`: a copy of the server log at the end of the drive, since Cleanup deletes the original.

A failed drive still writes `page.txt`, with the failing step on its last line, and `page.png` whenever the page was reached. Evidence comes from the page a user opens at `/`, not from calling components or the API alone.

## Cleanup

```sh
: "${VERIFY_RUN_DIR:=.verify/run}" "${VERIFY_EVIDENCE_DIR:=.verify/evidence}" "${PORT:=3000}"
ours=""
if [ -s "$VERIFY_RUN_DIR/pids" ]; then
  while read -r pid; do
    ps -o command= -p "$pid" 2>/dev/null | grep -q 'server/index.ts' || continue
    ours="$ours $pid"
    kill -TERM "$pid" 2>/dev/null || continue
    i=0
    while kill -0 "$pid" 2>/dev/null; do
      i=$((i + 1))
      if [ "$i" -ge 10 ]; then kill -KILL "$pid" 2>/dev/null; break; fi
      sleep 1
    done
  done <"$VERIFY_RUN_DIR/pids"
fi
holder=$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null || true)
for pid in $ours; do
  if echo "$holder" | grep -qx "$pid"; then echo "port $PORT is still held by PID $pid, which Launch started"; exit 1; fi
done
if [ -n "$holder" ]; then echo "note: port $PORT is held by PID $holder, which this map did not start"; fi
rm -rf "$VERIFY_RUN_DIR"
echo "stopped; evidence kept in $VERIFY_EVIDENCE_DIR:"
find "$VERIFY_EVIDENCE_DIR" -type f 2>/dev/null | sort
```

Cleanup stops a recorded PID only while it still runs `server/index.ts`, so a PID reused after a crash or reboot is left alone. The server exits on `SIGTERM` after closing its listener (`server/index.ts`). `dist/` is a build output, not instance state, and is left in place.

## Features

- [Greeting](features/greeting.md): the page loads and shows the greeting the server sends.
