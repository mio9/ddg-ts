# ddg-ts

A small Bun/TypeScript library for searching DuckDuckGo, best-effortly ported from
the original [`ddgr`](https://github.com/jarun/ddgr) written in python. Because of the nature
of this repository as a port, we opt to follow the original license of GPLv3.

> While our goal here is to faifully port ddgr into typescript/javascript, not all functionalities are
> being ported at once. Please check [ddgr.md](/ddgr.md) for what is ported and what is not.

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
bun run cli.ts -r us-en -t w typescript
# or, when installed as a package:
ddg-ts --unsafe typescript
```

The CLI follows ddgr's option semantics for the features implemented here:
positional `KEYWORD`s, `-r/--reg`, `-t/--time` (`d`, `w`, `m`, `y`), `--unsafe`,
`--json` (JSON is the only output format), and `-h/--help`. It prints the same
JSON array as `JSON.stringify(results, null, 2)`.

## Development

```bash
bun install
bun run typecheck
bun test
```
