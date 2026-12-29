import { collectSource, createReader, inRange, mergeArticles, SOURCES } from "./collector.js";
import { journalIssns } from "./journals.js";

const FRESH_MS = 15 * 60 * 1000;

function cachedResult(key, storage) {
  try {
    const cached = JSON.parse(storage?.getItem(key) ?? "null");
    if (cached?.range && Array.isArray(cached.articles)
        && cached.articles.every(a => a?.id && Array.isArray(a.authors) && a.publication_date)) {
      return cached;
    }
  } catch { /* The app also works with browser storage disabled. */ }
}

function saveResult(key, result, storage) {
  try {
    storage?.setItem(key, JSON.stringify(result));
  } catch { /* Never discard live articles or evict reader settings to fit a cache. */ }
}

export async function collectFeed({ journals, range, signal, refresh, onUpdate, storage, reader = createReader }) {
  const results = Object.create(null);
  const pending = [];
  for (const journal of journals) {
    const ids = journalIssns(journal.issn);
    const row = {};
    results[journal.issn] = row;
    for (const source of SOURCES) {
      const key = "jcm-feed-v1:" + source + ":" + ids.join(",");
      const cache = ids.length ? cachedResult(key, storage) : null;
      if (cache && !refresh && cache.range.to === range.to && cache.range.from <= range.from
          && Date.now() - cache.checkedAt < FRESH_MS) {
        row[source] = cache;
      } else {
        row[source] = { ...cache, loading: true };
        pending.push({ journal, source, key, cache });
      }
    }
  }
  onUpdate({ ...results });
  await Promise.all(SOURCES.map(async source => {
    const read = reader(source, signal);
    for (const job of pending.filter(j => j.source === source)) {
      if (signal.aborted) return;
      const { journal, key, cache } = job;
      const result = await collectSource(source, journal, range, read);
      if (signal.aborted) return;
      if (!result.error) {
        result.checkedAt = Date.now();
        result.range = range;
        saveResult(key, result, storage);
      } else if (cache) {
        result.articles = [...cache.articles, ...result.articles];
        result.cachedAt = cache.checkedAt;
      }
      results[journal.issn] = { ...results[journal.issn], [source]: result };
      onUpdate({ ...results });
    }
  }));
  return results;
}

export function feedSummary(journals, results, range) {
  const articles = mergeArticles(journals, results, range);
  const status = journals.map(journal => {
    const row = results[journal.issn];
    const loading = SOURCES.some(s => !row?.[s] || row[s].loading);
    const counts = SOURCES.map(source => {
      const result = row?.[source];
      if (!result || result.loading) return source + " …";
      if (result.error) return source + " incomplete";
      return source + " " + result.articles.filter(a => inRange(a, range)).length;
    });
    const issues = SOURCES.filter(s => row?.[s]?.error).map(s => {
      const { error, cachedAt } = row[s];
      const suffix = cachedAt ? " (saved " + new Date(cachedAt).toLocaleString() + ")" : "";
      return s + " · " + error + suffix;
    });
    return {
      ...journal, loading, issues, counts,
      count: articles.filter(a => a.issn === journal.issn).length,
      unavailable: issues.length === SOURCES.length,
    };
  });
  return { articles, status, loading: status.some(j => j.loading) };
}
