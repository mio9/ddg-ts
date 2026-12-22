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

## Development

```bash
bun install
bun run typecheck
bun test
```
