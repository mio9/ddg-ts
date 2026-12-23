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

`searchBrowser` opens a headed Playwright Chromium window and navigates directly to
DuckDuckGo's search URL (`https://duckduckgo.com/?q=...&ia=web`), rather than fetching
HTML and injecting it. It extracts titles, URLs, and snippets, including the current
`data-result="snippet"` markup, into `title`, `url`, and `abstract` fields.

```bash
bunx playwright install chromium
```

Set `debug: true` or `DDG_TS_DEBUG=1` to write step-by-step browser logs to
stderr. JSON results remain on stdout. The browser path requires a graphical session;
DuckDuckGo can still return an anomaly or error page for automated or IP-flagged
requests, and those responses are reported as errors rather than empty results.

## CLI

```bash
bun run cli.ts -r us-en -t w typescript
# or, when installed as a package:
ddg-ts --unsafe typescript

# Experimental rendered-page path:
bun run cli.ts --browser typescript
DDG_TS_DEBUG=1 bun run cli.ts --browser typescript
```

The CLI follows ddgr's option semantics for the implemented features:
positional `KEYWORD`s, `-r/--reg`, `-t/--time` (`d`, `w`, `m`, `y`), `--unsafe`,
`--json` (JSON is the only output format), `--browser`, and `-h/--help`. It prints
the same JSON array as `JSON.stringify(results, null, 2)`.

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
A live headed-browser smoke test also verified HTTP 200 navigation and non-empty
abstracts for all 10 results.
