# ddg-ts

A small TypeScript/JavaScript library for searching DuckDuckGo, best-effortly ported from
the original [`ddgr`](https://github.com/jarun/ddgr) written in Python. Because of
this repository's nature as a port, we opt to follow the original GPLv3 license.

> The goal is to port `ddgr` into TypeScript/JavaScript, but not all functionality
> is ported at once. See [DDGR.md](DDGR.md) for the implemented and unimplemented
> functionality comparison.

## Usage

### HTML endpoint (default)

```ts
import { search } from "ddg-ts";

const results = await search("typescript", {
  region: "us-en",
  duration: "w",
  safe: true,
});

console.log(JSON.stringify(results, null, 2));
```

`search` returns an array of JSON-ready objects with `title`, `url`, and
`abstract` fields. This is the original server-rendered HTML endpoint path and is
unchanged by the experimental browser path.

### Rendered browser page (experimental)

```ts
import { searchBrowser } from "ddg-ts";

const results = await searchBrowser("typescript", {
  region: "us-en",
  duration: "w",
  safe: true,
  debug: true,
});
```

`searchBrowser` connects to an existing Chromium browser through its CDP debug
endpoint (default `ws://localhost:9222/devtools/browser`) and reuses an existing
DuckDuckGo tab, or opens one in the browser's default context. It navigates
directly to DuckDuckGo's search URL (`https://duckduckgo.com/?q=...&ia=web`) and
extracts titles, URLs, and snippets, including the current `data-result="snippet"`
markup, into `title`, `url`, and `abstract` fields. It does not launch or close
the browser. Connections and the tab are reused across calls in the same process;
call `disconnectBrowser()` to disconnect without closing the browser or tab. The
CLI disconnects on exit but leaves the tab open for the next invocation.

### Chrome remote debugging setup

Start a separate Chrome profile with remote debugging enabled. A dedicated
`--user-data-dir` keeps your normal Chrome profile untouched and is required by
recent Chrome versions for remote debugging.

**macOS:**

```bash
mkdir -p "$HOME/.chrome-remote-debugging"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.chrome-remote-debugging" \
  --no-first-run \
  --no-default-browser-check
```

**Linux:**

```bash
google-chrome \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.chrome-remote-debugging" \
  --no-first-run \
  --no-default-browser-check
```

#### Manual opening guide

1. Open a terminal and run the command for your platform above. Launching Chrome
   from the normal app icon does not pass the remote-debugging flags.
2. In the new Chrome window, open `https://duckduckgo.com/`.
3. Leave Chrome running and open another terminal for:

   ```bash
   bun run cli.ts --browser typescript
   # Or keep a session open for newline-delimited queries:
   bun run cli.ts --browser -L
   ```

On Windows, launch `chrome.exe` with the same flags. Edge and Brave accept the
same remote-debugging options. Leave the browser process running, then use
`ws://localhost:9222/devtools/browser` as the default ddg-ts endpoint. Set
`browserDebugUrl` or `DDG_BROWSER_DEBUG_URL` to use a different endpoint.

Set `debug: true` or `DDG_TS_DEBUG=1` to write step-by-step browser logs to
stderr. JSON results remain on stdout. The browser must already be running;
DuckDuckGo can still return an anomaly or error page for automated or IP-flagged
requests, and those responses are reported as errors rather than empty results.

## CLI

```bash
bun run cli.ts -r us-en -t w typescript
# or, when installed as a package:
ddg-ts --unsafe typescript

# Existing browser debug path (default endpoint: ws://localhost:9222/devtools/browser):
bun run cli.ts --browser typescript
DDG_TS_DEBUG=1 bun run cli.ts --browser typescript

# Long-running browser session: one query per stdin line, JSON Lines output:
bun run cli.ts --browser --long-running
```

The CLI follows ddgr's option semantics for the implemented features:
positional `KEYWORD`s, `-r/--reg`, `-t/--time` (`d`, `w`, `m`, `y`), `--unsafe`,
`--json` (JSON is the only output format), `--browser`, `-L/--long-running`, and
`-h/--help`. Normal mode prints the same JSON array as
`JSON.stringify(results, null, 2)`. In `-L/--long-running` mode, stdin is read one
query per line, blank lines are ignored, and each result array is printed as one
compact JSON line. The process stays alive until EOF (Ctrl-D); search errors go
to stderr and later queries still run. Positional `KEYWORD`s are not accepted in
this mode. Combine `--long-running` with `--browser` to keep the CDP session
alive between queries.

## Development

```bash
bun install
bun run build
bunx playwright install chromium
bun run typecheck
bun test
```

The tests use mocked HTML and an intercepted browser response with current
`data-result="snippet"` markup, so they do not depend on the live search service.
The browser-mode test verifies connection/tab reuse and that no new browser is launched.
CLI tests cover newline-delimited stdin searches and error recovery.
