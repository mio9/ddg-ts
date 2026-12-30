import { expect, mock, test } from "bun:test";
import * as actualPlaywright from "playwright";
import type { Page } from "playwright";
import { disconnectBrowser, searchBrowser } from "./index.ts";

test("searchBrowser reuses its connection and DuckDuckGo tab across searches", async () => {
  const browser = await actualPlaywright.chromium.launch({ headless: true });
  const requestedUrls: string[] = [];
  let page: Page | undefined;
  let newPageCalls = 0;
  const close = mock(async () => {});
  const wrappedBrowser = {
    contexts: () => [{
      pages: () => page ? [page] : [],
      newPage: async () => {
        newPageCalls++;
        const newPage = await browser.newPage();
        page = newPage;
        await newPage.route("https://duckduckgo.com/**", async (route) => {
          requestedUrls.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "text/html",
            body: `
              <article data-testid="result">
                <h2><a data-testid="result-title-a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2F">
                  Example <b>result</b>
                </a></h2>
                <div data-result="snippet"> A   useful <br> snippet </div>
              </article>
              <article data-testid="result">
                <h2><a href="/search?q=ignore">Ignore me</a></h2>
                <div>Not a result</div>
              </article>
              <article data-testid="result">
                <h2><a href="https://example.org/?a=1&amp;b=2">Second result</a></h2>
                <div class="result__snippet">Another abstract</div>
              </article>
            `,
          });
        });
        return newPage;
      },
    }],
    isConnected: () => true,
    close,
  };
  const originalError = console.error;
  const logs: string[] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  };
  const connectOverCDP = mock(async () => wrappedBrowser);
  const launch = mock(async () => {
    throw new Error("browser mode must not launch a new browser");
  });
  mock.module("playwright", () => ({
    chromium: { connectOverCDP, launch },
  }));

  const expectedResults = [
    {
      title: "Example result",
      url: "https://example.com/",
      abstract: "A useful snippet",
    },
    {
      title: "Second result",
      url: "https://example.org/?a=1&b=2",
      abstract: "Another abstract",
    },
  ];
  const options = {
    region: "uk-en",
    duration: "w" as const,
    safe: false,
    debug: true,
  };

  try {
    const firstResults = await searchBrowser(" hello world ", options);
    const secondResults = await searchBrowser("second query", options);

    expect(firstResults).toEqual(expectedResults);
    expect(secondResults).toEqual(expectedResults);
    expect(requestedUrls).toHaveLength(2);
    const firstUrl = new URL(requestedUrls[0]!);
    expect(connectOverCDP).toHaveBeenCalledTimes(1);
    expect(connectOverCDP).toHaveBeenCalledWith("ws://localhost:9222/devtools/browser");
    expect(launch).not.toHaveBeenCalled();
    expect(newPageCalls).toBe(1);
    expect(close).not.toHaveBeenCalled();
    expect(firstUrl.origin + firstUrl.pathname).toBe("https://duckduckgo.com/");
    expect(firstUrl.searchParams.get("q")).toBe("hello world");
    expect(firstUrl.searchParams.get("ia")).toBe("web");
    expect(firstUrl.searchParams.get("kl")).toBe("uk-en");
    expect(firstUrl.searchParams.get("df")).toBe("w");
    expect(firstUrl.searchParams.get("kp")).toBe("-2");
    expect(new URL(requestedUrls[1]!).searchParams.get("q")).toBe("second query");

    const output = logs.join("\n");
    for (const step of [
      "[DEBUG] loading Playwright",
      "[DEBUG] connecting to browser debug endpoint ws://localhost:9222/devtools/browser",
      "[DEBUG] creating browser page",
      "[DEBUG] navigating to ",
      "[DEBUG] navigation response: 200",
      "[DEBUG] waiting for rendered search results",
      "[DEBUG] extracting rendered results",
      "[DEBUG] extracted 2 results",
    ]) {
      expect(output).toContain(step);
    }
    expect(output).not.toContain("closing browser page");
    expect(output).not.toContain("disconnecting browser");

    await disconnectBrowser();
    expect(close).toHaveBeenCalledTimes(1);

    // A new process would create a new Playwright wrapper, but can reuse the
    // DuckDuckGo tab left open by the previous invocation.
    const thirdResults = await searchBrowser("third query", options);
    expect(thirdResults).toEqual(expectedResults);
    expect(connectOverCDP).toHaveBeenCalledTimes(2);
    expect(newPageCalls).toBe(1);
    expect(requestedUrls).toHaveLength(3);
    expect(new URL(requestedUrls[2]!).searchParams.get("q")).toBe("third query");
    expect(logs.join("\n")).toContain("[DEBUG] reusing browser page");
  } finally {
    await disconnectBrowser().catch(() => {});
    mock.module("playwright", () => actualPlaywright);
    console.error = originalError;
    await browser.close();
  }
}, 15000);
