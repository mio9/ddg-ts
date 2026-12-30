import { expect, mock, test } from "bun:test";
import * as actualPlaywright from "playwright";
import { searchBrowser } from "./index.ts";

test("searchBrowser uses browser debug and extracts rendered results", async () => {
  const browser = await actualPlaywright.chromium.launch({ headless: true });
  let requestedUrl = "";
  const close = mock(async () => {});
  const wrappedBrowser = {
    contexts: () => [{
      newPage: async () => {
        const page = await browser.newPage();
        await page.route("https://duckduckgo.com/**", async (route) => {
          requestedUrl = route.request().url();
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
        return page;
      },
    }],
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

  try {
    const results = await searchBrowser(" hello world ", {
      region: "uk-en",
      duration: "w",
      safe: false,
      debug: true,
    });

    expect(results).toEqual([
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
    ]);
    const url = new URL(requestedUrl);
    expect(connectOverCDP).toHaveBeenCalledWith("ws://localhost:9222/devtools/browser");
    expect(launch).not.toHaveBeenCalled();
    expect(url.origin + url.pathname).toBe("https://duckduckgo.com/");
    expect(url.searchParams.get("q")).toBe("hello world");
    expect(url.searchParams.get("ia")).toBe("web");
    expect(url.searchParams.get("kl")).toBe("uk-en");
    expect(url.searchParams.get("df")).toBe("w");
    expect(url.searchParams.get("kp")).toBe("-2");
    expect(close).toHaveBeenCalledTimes(1);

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
      "[DEBUG] closing browser page",
      "[DEBUG] browser page closed",
      "[DEBUG] disconnecting browser",
      "[DEBUG] browser disconnected",
    ]) {
      expect(output).toContain(step);
    }
  } finally {
    mock.module("playwright", () => actualPlaywright);
    console.error = originalError;
    await browser.close();
  }
}, 15000);
