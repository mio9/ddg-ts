# ddgr functionality in ddg-ts

This project ports the core DuckDuckGo search paths from the reference
[`ddgr`](../../reference/ddgr/ddgr) implementation into a TypeScript/JavaScript library.
It does not port the full `ddgr` command-line application; a minimal JSON CLI
wrapper is included.

## Implemented

### Library API

`index.ts` exports:

- `search(query, options)` for DuckDuckGo's server-rendered HTML endpoint.
- `searchBrowser(query, options)` for the experimental normal-page browser path.
- The `SearchResult`, `SearchOptions`, and `BrowserSearchOptions` TypeScript types.

Both search functions return a JSON-serializable array with the same fields as
`ddgr --json`:

```json
[
  {
    "title": "Result title",
    "url": "https://example.com/",
    "abstract": "Result description"
  }
]
```

The library returns objects rather than a serialized JSON string; use
`JSON.stringify` when a string is needed.

```ts
import { search, searchBrowser } from "ddg-ts";

const htmlResults = await search("typescript", {
  region: "us-en",
  duration: "w",
  safe: true,
});

const renderedResults = await searchBrowser("typescript", {
  region: "us-en",
  duration: "w",
  safe: true,
  debug: true,
});
```

### HTML endpoint fetching and parsing

- Sends a form-encoded `POST` request to DuckDuckGo's HTML endpoint.
- Uses ddgr's request parameters for the query, region, duration, and safe search
  (`q`, `kl`, `df`, and `kp`, with the other reference defaults).
- Parses the first HTML results page with Cheerio.
- Extracts each result's title, destination URL, and snippet as `abstract`.
- Skips DuckDuckGo internal `/search` links and entries without a destination.
- Unwraps DuckDuckGo redirect URLs (`uddg`, and the reference's `q` + `sa` form)
  and decodes HTML entities in URLs and text.
- Returns HTTP errors and rejects empty queries instead of silently returning an
  empty result set. HTTP 202 anomaly/challenge responses have an explicit error.

### Rendered browser page (experimental)

- Connects to an existing Chromium browser through CDP at
  `ws://localhost:9222/devtools/browser` by default and reuses an existing
  DuckDuckGo tab, or opens one in its default context. It navigates directly to
  `https://duckduckgo.com/?q=...&ia=web` instead of fetching HTML and injecting it
  or using the HTML endpoint. The browser is not launched or closed; set
  `browserDebugUrl` or `DDG_BROWSER_DEBUG_URL` for another debug endpoint.
- Caches CDP connections and reuses the tab across calls in the same process.
  `disconnectBrowser()` disconnects without closing the browser or tab. The CLI
  disconnects on exit but leaves the tab open for the next invocation.
- Waits for rendered result cards, then extracts their title, destination URL,
  and snippet into the same `SearchResult` shape. Supports the current
  `data-result="snippet"` markup as well as legacy snippet selectors.
- Reuses the HTML path's text cleanup and DuckDuckGo redirect unwrapping.
- Forwards `region`, `duration`, and `safe: false` as `kl`, `df`, and `kp` URL
  parameters when supplied.
- Logs loading Playwright, debug connection, page creation/reuse, navigation,
  final URL, result waiting, and extraction to stderr when `debug: true` or
  `DDG_TS_DEBUG=1` is enabled.
- Leaves the DuckDuckGo tab open after searches so subsequent invocations can
  reuse it instead of repeatedly creating tabs.
- Reports HTTP 202 responses and DuckDuckGo `/static-pages/home-error/` redirects
  as errors rather than waiting for result cards indefinitely.

The browser path returns DuckDuckGo's rendered result cards; it does not fetch or
extract the full content of each destination webpage.

### Command-line wrapper

`cli.ts` provides a minimal JSON CLI wrapper around both search paths:

```bash
bun run cli.ts -r us-en -t w typescript
# or, when installed as a package:
ddg-ts --unsafe typescript

# Existing browser debug path with step logs (default port 9222):
DDG_TS_DEBUG=1 bun run cli.ts --browser typescript

# Long-running browser session: one query per stdin line, JSON Lines output:
bun run cli.ts --browser --long-running
```

It follows ddgr's option semantics for the implemented features: positional
`KEYWORD`s, `-r/--reg`, `-t/--time` (`d`, `w`, `m`, `y`), `--unsafe`, `--json`
(accepted for compatibility; JSON is the only output format), `--browser`,
`-L/--long-running`, and `-h/--help`. Errors print to stderr and exit non-zero: usage
errors show usage plus `ddg-ts: error: ...` (exit 2, argparse-style); runtime
errors print `[ERROR] message` (ddgr's log format) with exit 1. Debug logs also go
to stderr, so they do not corrupt JSON on stdout.

`-L/--long-running` reads stdin one query per line until EOF, ignores blank lines,
and prints one compact JSON result array per query. Search errors are reported to
stderr without stopping later queries; any failed query makes the eventual exit
status non-zero. Positional `KEYWORD`s are rejected in this mode. Use it with
`--browser` to reuse the cached CDP connection between queries.

### Search options

| Option | Default | Behavior |
| --- | --- | --- |
| `region` | `"us-en"` for `search` | DuckDuckGo region/language parameter (`kl`). |
| `duration` | `""` | `""`, `"d"`, `"w"`, `"m"`, or `"y"` for the ddgr time filter. |
| `safe` | `true` | Safe search on by default; `false` disables it. |
| `debug` | `false` | Browser step logs to stderr; `searchBrowser` only. |
| `browserDebugUrl` | `"ws://localhost:9222/devtools/browser"` | Existing browser CDP endpoint; `searchBrowser` only. |

The HTML path uses standard `fetch` and `Response` APIs and Cheerio for parsing.
The browser path uses the `playwright` runtime dependency to connect over CDP to an
already-running Chromium-based browser with remote debugging enabled.

## Not implemented / intentionally out of scope

The following `ddgr` functionality is not part of this library slice:

- The full `ddgr` CLI, argument parser, interactive omniprompt/REPL, colors, and
  terminal formatting. Only the minimal JSON wrapper and line-oriented
  `--long-running` mode above are included.
- Opening result links in an external browser, bangs, `--ducky`, custom URL
  handlers, and browser log handling. Rendering DuckDuckGo's own result page in an
  existing browser through CDP is implemented; opening each result is not.
- Fetching and extracting the full content of each destination result webpage.
- Instant answers (`--instant`) and related-topic/instant-answer JSON data.
- Pagination (`next`, `previous`, and `first page`) and fetching multiple pages
  in one call.
- Result-count limiting (`-n`/`--num`), reverse result ordering, and expanded
  URL display modes. URLs are always returned in full.
- Explicit site filters (`-w`/`--site`); callers can include DuckDuckGo
  `site:` syntax in the query string.
- Proxy support, custom user-agent selection, query completion, spawn modes, and
  ddgr's full stdin keyword handling.
- Exact ddgr display formatting, including its special filetype-label
  presentation. Text whitespace is normalized.
- Complete HTML5 named-entity decoding. Common named entities and numeric
  character references are handled; unknown named entities are preserved.

The parsers target DuckDuckGo's current HTML and normal-page result markup, including
`data-result="snippet"`. Markup changes may require selector updates. DuckDuckGo can
still return anomaly pages or IP/environment error redirects; those are reported as
errors rather than empty results.

## Verification

```bash
bun install
bunx playwright install chromium
bun run typecheck
bun test
```

The tests use mocked DuckDuckGo HTML responses and a real Chromium page with an
intercepted normal-page response, including current `data-result="snippet"` markup.
The browser-mode test verifies the CDP connection and that browser mode does not
launch a new browser. CLI tests cover newline-delimited stdin searches and error
recovery. They do not depend on the live search service.
