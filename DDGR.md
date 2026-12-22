# ddgr functionality in ddg-ts

This project ports the core DuckDuckGo HTML search path from the reference
[`ddgr`](../../reference/ddgr/ddgr) implementation into a Bun/TypeScript library.
It does not port the full `ddgr` command-line application; a minimal JSON
CLI wrapper is included.

## Implemented

### Library API

`index.ts` exports `search(query, options)` and the `SearchResult` and
`SearchOptions` TypeScript types.

```ts
import { search } from "./index.ts";

const results = await search("typescript", {
  region: "us-en",
  duration: "w",
  safe: true,
});

console.log(JSON.stringify(results, null, 2));
```

The returned value is a JSON-serializable array with the same result fields as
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

### Command-line wrapper

`cli.ts` provides a minimal JSON CLI wrapper around `search()`:

```bash
bun run cli.ts -r us-en -t w typescript
# or, when installed as a package:
ddg-ts --unsafe typescript
```

It follows ddgr's option semantics for the features implemented here:
positional `KEYWORD`s, `-r/--reg`, `-t/--time` (`d`, `w`, `m`, `y`), `--unsafe`,
`--json` (accepted for compatibility; JSON is the only output format), and
`-h/--help`. Errors print to stderr and exit non-zero: usage errors show usage
plus `ddg-ts: error: ...` (exit 2, argparse-style); runtime errors print
`[ERROR] message` (ddgr's log format) with exit 1.

### Fetching and parsing

- Sends a form-encoded `POST` request to DuckDuckGo's HTML endpoint.
- Uses ddgr's request parameters for the query, region, duration, and safe
  search (`q`, `kl`, `df`, and `kp`, with the other reference defaults).
- Parses the first HTML results page with Bun's built-in `HTMLRewriter`.
- Extracts each result's title, destination URL, and snippet as `abstract`.
- Skips DuckDuckGo internal `/search` links and entries without a destination.
- Unwraps DuckDuckGo redirect URLs (`uddg`, and the reference's `q` + `sa`
  form) and decodes HTML entities in URLs and text.
- Returns HTTP errors and rejects empty queries instead of silently returning
  an empty result set.

### Search options

| Option | Default | Behavior |
| --- | --- | --- |
| `region` | `"us-en"` | DuckDuckGo region/language parameter (`kl`). |
| `duration` | `""` | `""`, `"d"`, `"w"`, `"m"`, or `"y"` for the ddgr time filter. |
| `safe` | `true` | Safe search on by default; `false` disables it. |

No third-party runtime dependency is required; the implementation uses Bun's
`fetch`, `Response`, and `HTMLRewriter` APIs.

## Not implemented / intentionally out of scope

The following `ddgr` functionality is not part of this library slice:

- The full `ddgr` CLI, argument parser, interactive omniprompt/REPL, stdin
  keyword handling, colors, and terminal formatting. Only the minimal JSON
  wrapper above is included.
- Browser opening, bangs, `--ducky`, GUI browser support, custom URL handlers,
  and browser log handling.
- Instant answers (`--instant`) and related-topic/instant-answer JSON data.
- Pagination (`next`, `previous`, and `first page`) and fetching multiple
  pages in one call.
- Result-count limiting (`-n`/`--num`), reverse result ordering, and expanded
  URL display modes. URLs are always returned in full.
- Explicit site filters (`-w`/`--site`); callers can include DuckDuckGo
  `site:` syntax in the query string.
- Proxy support, custom user-agent selection, query completion, and spawn/stdin
  modes.
- Exact ddgr display formatting, including its special filetype-label
  presentation. Text whitespace is normalized.
- Complete HTML5 named-entity decoding. Common named entities and numeric
  character references are handled; unknown named entities are preserved.

The parser targets ddgr's current HTML result classes. DuckDuckGo markup changes
may require selector updates.

## Verification

```bash
bun run typecheck
bun test
```

The test uses a mocked DuckDuckGo response, so it does not depend on the live
search service.
