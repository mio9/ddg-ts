#!/usr/bin/env node

import { pathToFileURL } from "node:url";
import { search, searchBrowser, type SearchOptions } from "./index.js";

const USAGE = `usage: ddg-ts [-h] [-r REG] [-t {d,w,m,y}] [--unsafe] [--browser] [--json] KEYWORD ...

Search DuckDuckGo from the terminal (JSON output only).

positional arguments:
  KEYWORD             search keywords

options:
  -h, --help          show this help message and exit
  -r, --reg REG       region-specific search e.g. 'us-en' for US (default);
                      visit https://duckduckgo.com/params
  -t, --time SPAN     time limit search [d (1 day), w (1 wk), m (1 month), y (1 year)]
  --unsafe            disable safe search
  --json              output in JSON format (JSON is the only supported format)
  --browser           use an existing browser through its WebSocket debug endpoint (port 9222)

`;

function takeValue(args: string[], index: number, flag: string): string {
  const value = args[index];
  if (value === undefined || value.startsWith("-")) {
    throw new Error(`argument ${flag}: expected one argument`);
  }
  return value;
}

export function parseCliArgs(args: string[]): {
  query: string;
  options: SearchOptions;
  help: boolean;
  browser?: boolean;
} {
  const options: SearchOptions = {};
  const keywords: string[] = [];
  let help = false;
  let positional = false;
  let browser = false;


  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (positional) {
      keywords.push(arg);
      continue;
    }
    if (arg === "--") {
      positional = true;
      continue;
    }
    if (arg === "-" || !arg.startsWith("-")) {
      keywords.push(arg);
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (arg === "--browser") {
      browser = true;
      continue;
    }
    if (arg === "--unsafe") {
      options.safe = false;
      continue;
    }
    if (arg === "--json") {
      // JSON is the only output format; accepted for ddgr compatibility.
      continue;
    }
    if (arg === "-r" || arg === "--reg") {
      options.region = takeValue(args, ++index, arg);
      continue;
    }
    if (arg === "-t" || arg === "--time") {
      const value = takeValue(args, ++index, arg);
      if (value !== "d" && value !== "w" && value !== "m" && value !== "y") {
        throw new Error(
          `argument ${arg}: invalid choice: '${value}' (choose from 'd', 'w', 'm', 'y')`,
        );
      }
      options.duration = value;
      continue;
    }
    throw new Error(`unrecognized arguments: ${arg}`);
  }

  return { query: keywords.join(" "), options, help, ...(browser ? { browser: true } : {}) };
}


// ddgr reports errors via logging with format '[%(levelname)s] %(message)s'.
function logError(message: string): void {
  console.error(`[ERROR] ${message}`);
}


async function main(args: string[]): Promise<void> {
  let parsed: ReturnType<typeof parseCliArgs>;
  try {
    parsed = parseCliArgs(args);
  } catch (error) {
    console.error(USAGE.trimEnd());
    console.error(`ddg-ts: error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
    return;
  }

  if (parsed.help) {
    console.log(USAGE);
    return;
  }

  try {
    if (!parsed.query.trim()) throw new Error("No keywords.");
    const results = parsed.browser
      ? await searchBrowser(parsed.query, parsed.options)
      : await search(parsed.query, parsed.options);
    console.log(JSON.stringify(results, null, 2));
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(entryPoint).href) {
  await main(process.argv.slice(2));
}
