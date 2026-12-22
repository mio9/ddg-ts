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
