/* global HTMLRewriter */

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
