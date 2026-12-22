# ddg-ts

A small Bun/TypeScript library for searching DuckDuckGo, based on the core HTML
search path in [`ddgr`](../../reference/ddgr/ddgr).

## Usage

```ts
import { search } from "./index.ts";

const results = await search("typescript", {
  region: "us-en",
  duration: "w",
  safe: true,
});

console.log(JSON.stringify(results, null, 2));
```

`search` returns an array of JSON-ready objects with `title`, `url`, and
`abstract` fields. See [DDGR.md](DDGR.md) for the complete implemented and
unimplemented ddgr feature comparison.

## CLI

```bash
bun run cli.ts --region us-en --duration w "typescript"
# or, when installed as a package:
ddg-ts "typescript"
```

The CLI prints the same JSON array as `JSON.stringify(results, null, 2)`.
Use `--no-safe` to disable safe search; `--help` lists all options.

## Development

```bash
bun install
bun run typecheck
bun test
```
