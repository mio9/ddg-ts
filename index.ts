/// <reference lib="dom" />

/* global HTMLRewriter */

import type { Browser } from "playwright";

export interface SearchResult {
  title: string;
  url: string;
  abstract: string;
}

export interface SearchOptions {
  region?: string;
  duration?: "" | "d" | "w" | "m" | "y";
  safe?: boolean;
}

export interface BrowserSearchOptions extends SearchOptions {
  /** Write browser step logs to stderr. */
  debug?: boolean;
}


const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  copy: "©",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: "\u00a0",
  ndash: "–",
  quot: '"',
  reg: "®",
  rdquo: "”",
  rsquo: "’",
  trade: "™",
};

function decodeEntities(value: string): string {
  return value.replace(
    /&(#(?:x[\da-f]+|\d+)|[a-z][\da-z]+);/gi,
    (entity, code: string) => {
      const numeric = /^#(?:x([\da-f]+)|(\d+))$/i.exec(code);
      if (numeric) {
        const point = Number.parseInt(numeric[1] ?? numeric[2] ?? "", numeric[1] ? 16 : 10);
        if (
          Number.isFinite(point) &&
          point >= 0 &&
          point <= 0x10ffff &&
          !(point >= 0xd800 && point <= 0xdfff)
        ) {
          return String.fromCodePoint(point);
        }
        return entity;
      }
      return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
    },
  );
}

function cleanText(value: string): string {
  return decodeEntities(value).replace(/\s+/g, " ").trim();
}

function resultUrl(href: string): string {
  const decodedHref = decodeEntities(href);
  try {
    const url = new URL(decodedHref, "https://duckduckgo.com");
    if (url.hostname === "duckduckgo.com" || url.hostname === "html.duckduckgo.com") {
      const target = url.searchParams.get("uddg") ??
        (url.searchParams.has("sa") ? url.searchParams.get("q") : null);
      if (target) return target;
    }
  } catch {
    // Keep malformed or relative result URLs as DuckDuckGo supplied them.
  }
  return decodedHref;
}

/** Search DuckDuckGo's HTML endpoint and return ddgr-compatible JSON-ready results. */
export async function search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) throw new Error("Query must not be empty");

  const response = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
      DNT: "1",
    },
    body: new URLSearchParams({
      q,
      b: "",
      df: options.duration ?? "",
      kf: "-1",
      kh: "1",
      kl: options.region ?? "us-en",
      kp: options.safe === false ? "-2" : "1",
      k1: "-1",
    }),
  });

  if (response.status === 202) {
    throw new Error(
      "DuckDuckGo returned an anomaly challenge (HTTP 202); try again later or use a proxy",
    );
  }

  if (!response.ok) {
    throw new Error(`DuckDuckGo request failed: ${response.status} ${response.statusText}`);
  }

  const results: SearchResult[] = [];
  let current: SearchResult | undefined;
  let capture: "title" | "abstract" | undefined;

  const rewriter = new HTMLRewriter()
    .on(".links_main", {
      element(element) {
        const result: SearchResult = { title: "", url: "", abstract: "" };
        current = result;
        capture = undefined;
        element.onEndTag(() => {
          if (current === result && result.url) {
            results.push({
              title: cleanText(result.title),
              url: result.url,
              abstract: cleanText(result.abstract),
            });
          }
          if (current === result) current = undefined;
          capture = undefined;
        });
      },
    })
    .on(".result__title a", {
      element(element) {
        const href = element.getAttribute("href");
        if (!current || !href || href.startsWith("/search")) return;
        current.url = resultUrl(href);
        capture = "title";
        element.onEndTag(() => {
          if (capture === "title") capture = undefined;
        });
      },
      text(text) {
        if (capture === "title" && current) current.title += text.text;
      },
    })
    .on(".result__snippet", {
      element(element) {
        if (!current) return;
        capture = "abstract";
        element.onEndTag(() => {
          if (capture === "abstract") capture = undefined;
        });
      },
      text(text) {
        if (capture === "abstract" && current) current.abstract += text.text;
      },
    });

  await rewriter.transform(new Response(await response.text())).text();
  return results;
}

/** Render DuckDuckGo's normal web page and return its search results. */
export async function searchBrowser(
  query: string,
  options: BrowserSearchOptions = {},
): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) throw new Error("Query must not be empty");

  const debug = options.debug ?? process.env.DDG_TS_DEBUG === "1";
  const log = (message: string) => {
    if (debug) console.error(`[DEBUG] ${message}`);
  };
  let browser: Browser | undefined;

  try {
    log("loading Playwright");
    const { chromium } = await import("playwright");
    log("launching Chromium");
    browser = await chromium.launch({ headless: false });

    log("creating browser page");
    const page = await browser.newPage();
    const url = new URL("https://duckduckgo.com/");
    url.searchParams.set("q", q);
    url.searchParams.set("ia", "web");
    if (options.region) url.searchParams.set("kl", options.region);
    if (options.duration) url.searchParams.set("df", options.duration);
    if (options.safe === false) url.searchParams.set("kp", "-2");
    log(`navigating to ${url.toString()}`);
    const response = await page.goto(url.toString(), { waitUntil: "domcontentloaded" });
    const status = response?.status() ?? 0;
    log(`navigation response: ${status || "none"}`);
    const finalUrl = page.url();
    log(`final page URL: ${finalUrl}`);
    if (finalUrl.includes("/static-pages/home-error/")) {
      throw new Error(
        "DuckDuckGo returned an unexpected browser error page; try again later or use a proxy",
      );
    }

    if (status === 202) {
      throw new Error(
        "DuckDuckGo returned an anomaly challenge (HTTP 202); try again later or use a proxy",
      );
    }
    if (response && !response.ok()) {
      throw new Error(`DuckDuckGo browser request failed: ${status} ${response.statusText()}`);
    }

    log("waiting for rendered search results");
    await page.waitForSelector("article[data-testid='result'], .result", { timeout: 15000 });
    log("extracting rendered results");
    const rendered = await page.evaluate(() => {
      const articles = Array.from(
        document.querySelectorAll<HTMLElement>("article[data-testid='result']"),
      );
      const cards = articles.length > 0
        ? articles
        : Array.from(document.querySelectorAll<HTMLElement>(".result"));
      return cards.flatMap((card) => {
        const link = card.querySelector<HTMLAnchorElement>(
          "a[data-testid='result-title-a'], h2 a, .result__title a",
        );
        const href = link?.getAttribute("href") ?? "";
        if (!link || !href || href.startsWith("/search")) return [];
        const snippet = card.querySelector<HTMLElement>(
          "[data-testid='result-snippet'], [data-result='snippet'], .result__snippet",
        );
        return [{
          title: link.textContent ?? "",
          url: href,
          abstract: snippet?.textContent ?? "",
        }];
      });
    });
    const results = rendered.map((result) => ({
      title: cleanText(result.title),
      url: resultUrl(result.url),
      abstract: cleanText(result.abstract),
    }));
    log(`extracted ${results.length} results`);
    return results;
  } catch (error) {
    log(`browser search failed: ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  } finally {
    if (browser) {
      log("closing browser");
      await browser.close();
      log("browser closed");
    }
  }
}
