#!/usr/bin/env bun
import { search, type SearchOptions } from "./index.ts";

const USAGE = `Usage: ddg-ts [options] <query...>

Options:
  --region <region>  DuckDuckGo region (default: us-en)
  --duration <span>  d, w, m, or y
  --no-safe          Disable safe search
  -h, --help         Show this help
`;

export function parseCliArgs(args: string[]): {
  query: string;
  options: SearchOptions;
  help: boolean;
} {
  const options: SearchOptions = {};
  const query: string[] = [];
  let help = false;
  let positional = false;

  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (positional) {
      query.push(arg);
      continue;
    }
    if (arg === "--") {
      positional = true;
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (arg === "--no-safe") {
      options.safe = false;
      continue;
    }
    if (arg === "--region" || arg === "--duration") {
      const value = args[++index];
      if (!value || value.startsWith("-")) {
        throw new Error(`${arg} requires a value`);
      }
      if (arg === "--region") {
        options.region = value;
      } else if (value === "d" || value === "w" || value === "m" || value === "y") {
        options.duration = value;
      } else {
        throw new Error("--duration must be one of: d, w, m, y");
      }
      continue;
    }
    if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }
    query.push(arg);
  }

  if (!help && query.length === 0) {
    throw new Error("Query is required; use --help for usage");
  }
  return { query: query.join(" "), options, help };
}

if (import.meta.main) {
  try {
    const { query, options, help } = parseCliArgs(Bun.argv.slice(2));
    if (help) {
      console.log(USAGE);
    } else {
      const results = await search(query, options);
      console.log(JSON.stringify(results, null, 2));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
