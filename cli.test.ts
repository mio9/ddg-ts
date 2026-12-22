/* global Bun */

import { expect, test } from "bun:test";
import { parseCliArgs } from "./cli";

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
