#!/usr/bin/env node

import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { disconnectBrowser, search, searchBrowser, type SearchOptions } from "./index.js";

const USAGE = `usage: ddg-ts [-h] [-r REG] [-t {d,w,m,y}] [--unsafe] [--browser] [-L|--long-running] [--json] KEYWORD ...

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
  -L, --long-running  read one search term per stdin line; output JSON Lines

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
  longRunning?: boolean;
} {
  const options: SearchOptions = {};
  const keywords: string[] = [];
  let help = false;
  let positional = false;
  let browser = false;
  let longRunning = false;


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
    if (arg === "-L" || arg === "--long-running") {
      longRunning = true;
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

  if (longRunning && keywords.length > 0) {
    throw new Error(
      "-L/--long-running reads search terms from stdin; positional KEYWORDs are not allowed",
    );
  }

  return {
    query: keywords.join(" "),
    options,
    help,
    ...(browser ? { browser: true } : {}),
    ...(longRunning ? { longRunning: true } : {}),
  };
}


// ddgr reports errors via logging with format '[%(levelname)s] %(message)s'.
function logError(message: string): void {
  console.error(`[ERROR] ${message}`);
}

/** Read newline-delimited queries until EOF, returning whether any search failed. */
export async function runLongRunning(
  input: NodeJS.ReadableStream,
  searchQuery: (query: string) => Promise<unknown>,
  writeOutput: (line: string) => void = (line) => console.log(line),
  reportError: (message: string) => void = logError,
): Promise<boolean> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  let failed = false;
  try {
    for await (const line of lines) {
      const query = line.trim();
      if (!query) continue;
      try {
        const results = await searchQuery(query);
        writeOutput(JSON.stringify(results) ?? "null");
      } catch (error) {
        failed = true;
        reportError(error instanceof Error ? error.message : String(error));
      }
    }
  } finally {
    lines.close();
  }
  return failed;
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
    const searchQuery = (query: string) =>
      parsed.browser
        ? searchBrowser(query, parsed.options)
        : search(query, parsed.options);

    if (parsed.longRunning) {
      const failed = await runLongRunning(process.stdin, searchQuery);
      if (failed) process.exitCode = 1;
    } else {
      if (!parsed.query.trim()) throw new Error("No keywords.");
      const results = await searchQuery(parsed.query);
      console.log(JSON.stringify(results, null, 2));
    }
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    await disconnectBrowser();
  }
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(entryPoint).href) {
  await main(process.argv.slice(2));
}
