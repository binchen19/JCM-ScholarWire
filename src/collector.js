import { journalIssns } from "./journals.js";

export const SOURCES = ["OpenAlex", "Crossref"];
const PAGE_SIZE = 100;

function normalizeDoi(doi) {
  return doi?.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "").toLowerCase();
}

function openAlexWork(work) {
  const doi = normalizeDoi(work.doi);
  return {
    id: doi || work.id,
    doi,
    title: work.title?.replace(/<[^>]*>/g, "").trim(),
    publication_date: work.publication_date,
    authors: (work.authorships || []).map(a => a.author?.display_name).filter(Boolean),
    url: work.primary_location?.landing_page_url || work.id,
    open_access: Boolean(work.open_access?.is_oa),
  };
}

function crossrefWork(work) {
  const parts = work["published-online"]?.["date-parts"]?.[0] || [];
  const doi = normalizeDoi(work.DOI);
  return {
    id: doi,
    doi,
    title: work.title?.[0]?.replace(/<[^>]*>/g, "").trim(),
    publication_date: parts.map(n => String(n).padStart(2, "0")).join("-"),
    authors: (work.author || []).map(a => a.name || [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean),
  };
}

function requestUrl(source, ids, { from, to }, page, cursor) {
  if (source === "OpenAlex") {
    const query = new URLSearchParams({
      filter: `locations.source.issn:${ids.join("|")},from_publication_date:${from},to_publication_date:${to}`,
      select: "id,title,doi,publication_date,authorships,primary_location,open_access",
      sort: "publication_date:desc",
      per_page: PAGE_SIZE,
      page,
    });
    return "https://api.openalex.org/works?" + query;
  }
  const query = new URLSearchParams({
    filter: [...ids.map(id => "issn:" + id), "type:journal-article",
      "from-online-pub-date:" + from, "until-online-pub-date:" + to].join(","),
    select: "DOI,title,author,published-online",
    rows: PAGE_SIZE,
    cursor,
  });
  return "https://api.crossref.org/works?" + query;
}

function wait(ms, signal) {
  if (ms <= 0) return;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

// Use one queue per provider. Public Crossref queries allow one request per second.
export function createReader(source, signal, fetchPage = fetch) {
  const interval = source === "Crossref" ? 1050 : 150;
  let nextStart = 0;
  return async url => {
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      if (nextStart - Date.now() > 10000) throw new Error("Provider asked to pause. Retry later.");
      await wait(nextStart - Date.now(), signal);
      signal.throwIfAborted();
      nextStart = Date.now() + interval;
      const timeout = AbortSignal.timeout(12000);
      let response;
      try {
        response = await fetchPage(url, { signal: AbortSignal.any([timeout, signal]) });
        if (response.ok) return await response.json();
      } catch (error) {
        // Slow responses can time out during the download as well as at connect.
        // Retry this page only, and never restart a cancelled collection.
        signal.throwIfAborted();
        if (attempt === 0 && (timeout.aborted || error.name === "TimeoutError" || error instanceof TypeError)) {
          nextStart = Math.max(nextStart, Date.now() + 500);
          continue;
        }
        throw timeout.aborted ? timeout.reason : error;
      }
      const { status } = response;
      const retryAfter = response.headers.get("Retry-After");
      const pause = retryAfter && !Number.isFinite(Number(retryAfter))
        ? Date.parse(retryAfter) - Date.now() : Number(retryAfter) * 1000;
      if (status === 429 || status >= 500) {
        nextStart = Math.max(nextStart, Date.now() + (pause || 1500));
        if (attempt === 0 && !(pause > 10000)) continue;
      }
      throw new Error(status === 429 ? "Rate limited (429)" : "HTTP " + status);
    }
  };
}

export function inRange(article, range) {
  return article.publication_date >= range.from && article.publication_date <= range.to;
}

// A failure on page 2 should leave page 1 usable, but never count as a full check.
export async function collectSource(source, journal, range, read) {
  const ids = journalIssns(journal.issn);
  if (!ids.length) return { articles: [], error: "Invalid ISSN" };
  const articles = new Map();
  const openAlex = source === "OpenAlex";
  let cursor = "*";
  let received = 0;
  let skipped = 0;
  try {
    for (let page = 1; ; page++) {
      if (openAlex && page * PAGE_SIZE > 10000) throw new Error("Paging limit reached");
      const data = await read(requestUrl(source, ids, range, page, cursor));
      const rows = openAlex ? data?.results : data?.message?.items;
      const total = openAlex ? data?.meta?.count : data?.message?.["total-results"];
      if (!Array.isArray(rows) || !Number.isInteger(total) || total < 0) {
        throw new Error("Unexpected response");
      }
      const before = articles.size;
      for (const row of rows) {
        const article = openAlex ? openAlexWork(row) : crossrefWork(row);
        if (!article.id || !/^\d{4}-\d\d-\d\d$/.test(article.publication_date)
            || !Number.isFinite(Date.parse(article.publication_date))) {
          skipped++;
          continue;
        }
        if (inRange(article, range)) articles.set(article.id, article);
      }
      received += rows.length;
      if (page > 1 && articles.size === before) throw new Error("Incomplete results");
      if (received >= total) break;
      if (!rows.length) throw new Error("Incomplete results");
      if (!openAlex) {
        cursor = data.message["next-cursor"];
        if (!cursor) throw new Error("Missing next page");
      }
    }
    if (skipped) throw new Error(skipped + " records missing a date or ID");
    return { articles: [...articles.values()] };
  } catch (error) {
    const message = error.name === "TimeoutError" ? "Timed out" : error.message;
    return { articles: [...articles.values()], error: message || "Request failed" };
  }
}

// OpenAlex supplies OA information. Prefer the publisher's online date from
// Crossref on a DOI match. Always merge in this order, regardless of network timing.
export function mergeArticles(journals, results, range) {
  const feed = new Map();
  for (const journal of journals) {
    for (const source of ["Publisher", ...SOURCES]) {
      const result = results[journal.issn]?.[source];
      for (const article of result?.articles || []) {
        if (!inRange(article, range)) continue;
        const other = feed.get(article.id);
        feed.set(article.id, {
          ...other, ...article,
          sources: [...new Set([...(other?.sources || []), source])],
          dateSource: source,
          title: article.title || other?.title,
          authors: article.authors.length ? article.authors : other?.authors || [],
          journal: journal.name,
          issn: journal.issn,
          journalColor: journal.color,
          correction: /^(?:corrigendum|erratum|correction)(?:\s+(?:to|for)\b|\s*[:–—]|$)/i.test(article.title || other?.title),
        });
      }
    }
  }
  return [...feed.values()].sort((a, b) =>
    b.publication_date.localeCompare(a.publication_date) || a.id.localeCompare(b.id)
  );
}
