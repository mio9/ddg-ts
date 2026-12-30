import * as Bun from "bun";
import { expect, test } from "bun:test";
import { Readable } from "node:stream";
import { parseCliArgs, runLongRunning } from "./cli";

test("parses ddgr-style options and keywords", () => {
  expect(parseCliArgs(["-r", "uk-en", "-t", "w", "--unsafe", "hello", "world"])).toEqual({
    query: "hello world",
    options: { region: "uk-en", duration: "w", safe: false },
    help: false,
  });
  expect(parseCliArgs(["--reg", "us-en", "--time", "d", "--json", "x"])).toEqual({
    query: "x",
    options: { region: "us-en", duration: "d" },
    help: false,
  });
});

test("parses the opt-in browser flag", () => {
  expect(parseCliArgs(["--browser", "31"])).toEqual({
    query: "31",
    options: {},
    help: false,
    browser: true,
  });
});


test("parses long-running stdin mode", () => {
  expect(parseCliArgs(["--browser", "--long-running"])).toEqual({
    query: "",
    options: {},
    help: false,
    browser: true,
    longRunning: true,
  });
  expect(parseCliArgs(["-L"])).toEqual({
    query: "",
    options: {},
    help: false,
    longRunning: true,
  });
  expect(() => parseCliArgs(["--long-running", "keyword"])).toThrow(
    "positional KEYWORDs are not allowed",
  );
});

test("supports the help flag and option delimiter", () => {
  expect(parseCliArgs(["-h"])).toEqual({ query: "", options: {}, help: true });
  expect(parseCliArgs(["--", "--literal", "-r"])).toEqual({
    query: "--literal -r",
    options: {},
    help: false,
  });
});

test("rejects invalid arguments", () => {
  expect(() => parseCliArgs(["--nope"])).toThrow("unrecognized arguments");
  expect(() => parseCliArgs(["-r"])).toThrow("expected one argument");
  expect(() => parseCliArgs(["-t", "year"])).toThrow("invalid choice");
});

test("long-running mode handles newline-delimited searches and continues after errors", async () => {
  const queries: string[] = [];
  const output: string[] = [];
  const errors: string[] = [];
  let active = 0;
  let maxActive = 0;

  const failed = await runLongRunning(
    Readable.from(["first query\n\n second query \nthird query\n"]),
    async (query) => {
      queries.push(query);
      active++;
      maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      active--;
      if (query === "second query") throw new Error("search failed");
      return [{ title: query, url: "https://example.com", abstract: "" }];
    },
    (line) => output.push(line),
    (message) => errors.push(message),
  );

  expect(queries).toEqual(["first query", "second query", "third query"]);
  expect(maxActive).toBe(1);
  expect(output.map((line) => JSON.parse(line))).toEqual([
    [{ title: "first query", url: "https://example.com", abstract: "" }],
    [{ title: "third query", url: "https://example.com", abstract: "" }],
  ]);
  expect(output.every((line) => !line.includes("\n"))).toBe(true);
  expect(errors).toEqual(["search failed"]);
  expect(failed).toBe(true);
});

// Verifies the entrypoint wiring: errors reach stderr and the process exits
// non-zero (usage error = 2, runtime error = 1), which parseCliArgs tests can't cover.
test("CLI prints errors to stderr and exits non-zero", async () => {
  const usageError = Bun.spawn(["bun", "run", "cli.ts", "--bogus"], { stderr: "pipe" });
  expect(await usageError.exited).toBe(2);
  expect(await new Response(usageError.stderr).text()).toContain("unrecognized arguments");

  const noKeywords = Bun.spawn(["bun", "run", "cli.ts"], { stderr: "pipe" });
  expect(await noKeywords.exited).toBe(1);
  expect(await new Response(noKeywords.stderr).text()).toContain("[ERROR] No keywords.");
});
