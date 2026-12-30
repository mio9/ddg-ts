/// <reference lib="dom" />

import { load } from "cheerio";
import type { Browser, Page } from "playwright";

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
  /** CDP endpoint of an existing Chromium browser. */
  browserDebugUrl?: string;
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

  const $ = load(await response.text());
  const results: SearchResult[] = [];

  $(".links_main").each((_, card) => {
    const result = $(card);
    const link = result.find(".result__title a").first();
    const href = link.attr("href");
    if (!href || href.startsWith("/search")) return;

    results.push({
      title: cleanText(link.text()),
      url: resultUrl(href),
      abstract: cleanText(result.find(".result__snippet").first().text()),
    });
  });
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
  let page: Page | undefined;
  const browserDebugUrl = options.browserDebugUrl ??
    process.env.DDG_BROWSER_DEBUG_URL ?? "ws://localhost:9222/devtools/browser";

  try {
    log("loading Playwright");
    const { chromium } = await import("playwright");
    log(`connecting to browser debug endpoint ${browserDebugUrl}`);
    browser = await chromium.connectOverCDP(browserDebugUrl);

    log("creating browser page");
    const context = browser.contexts()[0];
    if (!context) {
      throw new Error("No browser context found; connect to a running Chromium browser");
    }
    page = await context.newPage();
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
    if (page) {
      log("closing browser page");
      await page.close();
      log("browser page closed");
    }
    if (browser) {
      log("disconnecting browser");
      await browser.close();
      log("browser disconnected");
    }
  }
}
