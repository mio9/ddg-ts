import { afterEach, expect, mock, test } from "bun:test";
import { search } from "./index";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("returns ddgr-shaped results from the HTML response", async () => {
  const html = `
    <div class="links_main">
      <h2 class="result__title">
        <a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2F&amp;sa=D">
          Tom &amp; Jerry <b>Guide</b>
        </a>
      </h2>
      <a class="result__snippet">A &lt;useful&gt; &#x1F600; result&nbsp;text</a>
    </div>
    <div class="links_main">
      <h2 class="result__title"><a href="/search?q=ignore">Ignore me</a></h2>
      <a class="result__snippet">Not a result</a>
    </div>
    <div class="links_main">
      <h2 class="result__title"><a href="https://example.org/?a=1&amp;b=2">Second result</a></h2>
      <a class="result__snippet">Another abstract</a>
    </div>`;
  const fetchMock = mock((..._args: Parameters<typeof fetch>) =>
    Promise.resolve(new Response(html)),
  );
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect });

  const results = await search("  hello world  ", {
    region: "uk-en",
    duration: "w",
    safe: false,
  });

  expect(results).toEqual([
    {
      title: "Tom & Jerry Guide",
      url: "https://example.com/",
      abstract: "A <useful> 😀 result text",
    },
    {
      title: "Second result",
      url: "https://example.org/?a=1&b=2",
      abstract: "Another abstract",
    },
  ]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe("https://html.duckduckgo.com/html/");
  expect(init?.method).toBe("POST");
  const body = init?.body as URLSearchParams;
  expect(body.get("q")).toBe("hello world");
  expect(body.get("kl")).toBe("uk-en");
  expect(body.get("df")).toBe("w");
  expect(body.get("kp")).toBe("-2");
});

test("rejects HTTP 202 anomaly challenge responses", async () => {
  const fetchMock = mock((..._args: Parameters<typeof fetch>) =>
    Promise.resolve(new Response("challenge", { status: 202 })),
  );
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect });

  await expect(search("hello")).rejects.toThrow(
    "DuckDuckGo returned an anomaly challenge (HTTP 202)",
  );
});
