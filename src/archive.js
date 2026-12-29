import { collectionDay, dateRange, daysUntil } from "./dates.js";
import { SOURCES, mergeArticles } from "./collector.js";
import { journalKey } from "./journals.js";

export function emptyArchive() {
  return { version: 1, articles: [], health: {}, updated: null };
}

export function validateArchive(data) {
  if (data?.version !== 1 || !data.health || !Array.isArray(data.articles) ||
      !data.articles.every(a => typeof a?.id === "string" && typeof a.issn === "string" &&
        Array.isArray(a.authors) && Array.isArray(a.sources) && a.discovered && a.publication_date)) {
    throw new Error("Invalid archive");
  }
  return data;
}

// Keep the original discovery day when an issue assignment or a second index
// brings a DOI back. An older snapshot may arrive after a browser refresh.
export function reconcile(old, incoming) {
  if (!old) return incoming;
  const [earlier, latest] = old.observed > incoming.observed ? [incoming, old] : [old, incoming];
  const rank = ["Publisher", "OpenAlex", "Crossref"];
  const preferred = rank.indexOf(earlier.dateSource) > rank.indexOf(latest.dateSource) ? earlier : latest;
  return {
    ...earlier, ...latest,
    title: latest.title || earlier.title,
    authors: latest.authors.length ? latest.authors : earlier.authors,
    open_access: latest.open_access ?? earlier.open_access,
    publication_date: preferred.publication_date,
    dateSource: preferred.dateSource,
    sources: [...new Set([...old.sources, ...incoming.sources])].sort(),
    firstSeen: old.firstSeen < incoming.firstSeen ? old.firstSeen : incoming.firstSeen,
    discovered: old.discovered < incoming.discovered ? old.discovered : incoming.discovered,
  };
}

export function combineArchives(base, incoming) {
  const items = new Map(base.articles.map(a => [a.id, a]));
  for (const a of incoming.articles) items.set(a.id, reconcile(items.get(a.id), a));
  const health = { ...base.health };
  for (const [id, checks] of Object.entries(incoming.health)) {
    health[id] = { ...health[id] };
    for (const [source, check] of Object.entries(checks)) {
      const prev = health[id][source];
      if (!prev || prev.at <= check.at) health[id][source] = check;
    }
  }
  return {
    version: 1, articles: [...items.values()], health,
    updated: base.updated > incoming.updated ? base.updated : incoming.updated,
  };
}

export function appendResults(base, journals, results, range, now = new Date().toISOString()) {
  const batch = emptyArchive();
  batch.updated = now;
  const day = collectionDay(new Date(now));
  for (const j of journals) {
    const key = journalKey(j.issn);
    const checks = {};
    for (const [source, result] of Object.entries(results[j.issn] || {})) {
      if (result.loading) continue;
      const previous = base.health[key]?.[source];
      checks[source] = {
        at: now, success: result.error ? previous?.success || null : now,
        count: result.articles.length, error: result.error || null, from: range.from, to: range.to,
      };
    }
    batch.health[key] = checks;
  }
  batch.articles = mergeArticles(journals, results, range).map(a => {
    const key = journalKey(a.issn);
    // A first import seeds the archive. Don't put 90 days of old papers into
    // the current issue. Subsequent late deposits appear on their discovery day.
    const seeded = Object.values(base.health[key] || {}).some(check => check.success);
    return { ...a, issn: key, firstSeen: day, observed: now, discovered: seeded ? day : a.publication_date };
  });
  return combineArchives(base, batch);
}

export function collectionWindow(archive, journals, today) {
  let days = 30;
  for (const journal of journals) {
    const checks = archive.health[journalKey(journal.issn)];
    for (const source of SOURCES) {
      const success = checks?.[source]?.success;
      if (!success) days = Math.max(days, 90);
      else days = Math.max(days, daysUntil(today, collectionDay(new Date(success))) + 29);
    }
  }
  return dateRange(days, today);
}

export function needsCheck(archive, journal, today) {
  const checks = archive.health[journalKey(journal.issn)];
  return SOURCES.some(s => !checks?.[s]?.success || checks[s].error ||
    collectionDay(new Date(checks[s].success)) < today);
}

export function weeklyArticles(articles, end) {
  const { from } = dateRange(7, end);
  return articles.filter(a => a.discovered >= from && a.discovered <= end)
    .sort((a, b) => b.discovered.localeCompare(a.discovered) || b.publication_date.localeCompare(a.publication_date));
}

export function articleLink(item) {
  if (item.doi) return "https://doi.org/" + encodeURI(item.doi).replaceAll("#", "%23").replaceAll("?", "%3F");
  return /^https?:\/\//i.test(item.url) ? item.url : undefined;
}

export function toRis(items) {
  return items.map(item => {
    const fields = [["TY", "JOUR"], ["TI", item.title], ["JO", item.journal],
      ...item.authors.map(name => ["AU", name]), ["PY", item.publication_date.slice(0, 4)],
      ["DA", item.publication_date.replaceAll("-", "/")], ["DO", item.doi], ["UR", articleLink(item)]];
    return fields.filter(([, value]) => value).map(([key, value]) =>
      key + "  - " + value.replace(/[\r\n]+/g, " ")).join("\r\n") + "\r\nER  - \r\n";
  }).join("\r\n");
}
