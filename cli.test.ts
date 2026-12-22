import { expect, test } from "bun:test";
import { parseCliArgs } from "./cli";

test("parses CLI query and library options", () => {
  expect(
    parseCliArgs(["--region", "uk-en", "--duration", "w", "--no-safe", "hello", "world"]),
  ).toEqual({
    query: "hello world",
    options: { region: "uk-en", duration: "w", safe: false },
    help: false,
  });
});

test("validates CLI arguments and supports the option delimiter", () => {
  expect(parseCliArgs(["--", "--literal"])).toEqual({
    query: "--literal",
    options: {},
    help: false,
  });
  expect(() => parseCliArgs([])).toThrow("Query is required");
  expect(() => parseCliArgs(["--duration", "year", "test"])).toThrow(
    "--duration must be one of",
  );
});
