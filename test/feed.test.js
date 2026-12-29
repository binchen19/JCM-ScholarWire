import test from "node:test";
import assert from "node:assert/strict";
import { collectSource, createReader } from "../src/collector.js";
import { collectFeed, feedSummary } from "../src/feed.js";
import { DEFAULT_JOURNALS, journalError, journalIssns } from "../src/journals.js";
import { dateRange, localDay, daysUntil, formatDate } from "../src/dates.js";

const range = dateRange(30, "2026-12-28");
const [journal, other] = DEFAULT_JOURNALS;
const work = (id, date = "2026-12-01") => ({
  id: "https://openalex.org/W" + id, doi: "https://doi.org/10.9999/A" + id,
  title: "Study " + id, publication_date: date,
  authorships: [{ author: { display_name: "A. Author" } }], open_access: { is_oa: true },
});
const deposit = (doi, day = 5) => ({
  DOI: doi, title: ["<i>Journalism</i> & Media"], "published-online": { "date-parts": [[2026, 12, day]] },
});
const alex = (results, count = results.length) => ({ results, meta: { count } });
const cross = (items, total = items.length, cursor) =>
  ({ message: { items, "total-results": total, "next-cursor": cursor } });
const options = { journals: [journal], range, signal: new AbortController().signal, onUpdate() {} };

test("calendar windows include today and do not lose a day to UTC or DST", () => {
  assert.equal(localDay(new Date(2026, 11, 28, 0, 5)), "2026-12-28");
  assert.deepEqual(range, { from: "2026-11-29", to: "2026-12-28" });
  assert.equal(dateRange(14, "2027-01-05").from, "2026-12-23");
  assert.equal(dateRange("7", "2024-03-06").from, "2024-02-29");
  assert.equal(formatDate("2026-12-28"), "Dec 28, 2026");
  assert.equal(daysUntil("2026-12-28", "2026-12-28"), 0);
  assert.equal(daysUntil("2026-03-09", "2026-03-08"), 1);
});

test("all default ISSNs validate, and older single-ISSN entries get both aliases", () => {
  for (const j of DEFAULT_JOURNALS) {
    for (const id of j.issn.split(",")) assert.equal(journalIssns(id).join(","), j.issn);
  }
  assert.deepEqual(journalIssns(" 2167082x "), ["2167-0811", "2167-082X"]);
  assert.deepEqual(journalIssns("10776990, 2161-4326"), ["1077-6990", "2161-4326"]);
  assert.ok(journalError({ name: "Other", issn: "1460-2466" }, [journal]));
  assert.ok(journalError({ name: "Other", issn: "0021-9915" }, []));
  assert.ok(journalError({ name: "Other", issn: "0021-9916,typo" }, []));
  assert.ok(!journalError({ name: "Other", issn: "1077-6990" }, [journal]));
});

test("fetches through OpenAlex page 3 and restricts the publication dates on both sides", async () => {
  const calls = [];
  const rows = Array.from({ length: 203 }, (_, i) => work(i));
  const result = await collectSource("OpenAlex", journal, range, async url => {
    const query = new URL(url).searchParams;
    calls.push(query);
    const start = (Number(query.get("page")) - 1) * Number(query.get("per_page"));
    return alex(rows.slice(start, start + 100), rows.length);
  });
  assert.equal(result.articles.length, 203);
  assert.equal(result.error, undefined);
  assert.deepEqual(calls.map(c => c.get("page")), ["1", "2", "3"]);
  assert.equal(calls[0].get("filter"), "locations.source.issn:0021-9916|1460-2466,from_publication_date:2026-11-29,to_publication_date:2026-12-28");
});

test("Crossref uses both ISSNs, online dates, and the exact next cursor", async () => {
  const calls = [];
  const result = await collectSource("Crossref", journal, range, async url => {
    const query = new URL(url).searchParams;
    calls.push(query);
    return calls.length === 1 ? cross([deposit("10.9999/a1")], 2, "a+b=/") : cross([deposit("10.9999/a2")], 2);
  });
  assert.equal(result.articles.length, 2);
  assert.equal(result.articles[0].publication_date, "2026-12-05");
  assert.equal(calls[0].get("filter"), "issn:0021-9916,issn:1460-2466,type:journal-article,from-online-pub-date:2026-11-29,until-online-pub-date:2026-12-28");
  assert.deepEqual(calls.map(c => c.get("cursor")), ["*", "a+b=/"]);
});

test("merged feed deduplicates DOIs, prefers online dates, keeps OA and authors, rejects future dates", async () => {
  const results = await collectFeed({ ...options, reader: source => async () => source === "OpenAlex"
    ? alex([work(1), work(2), work(1), work(4, "2027-01-01"), work(5, "2026-11-28")])
    : cross([deposit("10.9999/a1"), deposit("10.9999/a3", 2)]) });
  const { status, articles } = feedSummary([journal], results, range);
  assert.equal(status[0].count, 3);
  assert.deepEqual(status[0].counts, ["OpenAlex 2", "Crossref 2"]);
  assert.deepEqual(articles.map(a => a.id), ["10.9999/a1", "10.9999/a3", "10.9999/a2"]);
  assert.equal(articles[0].title, "Journalism & Media");
  assert.equal(articles[0].publication_date, "2026-12-05");
  assert.equal(articles[0].open_access, true);
  assert.deepEqual(articles[0].authors, ["A. Author"]);
});

test("December regression: three JCMC and four SM+S records survive empty OpenAlex results", async () => {
  const journals = DEFAULT_JOURNALS.slice(-2);
  const jcmc = [deposit("10.1093/jcmc/zmag026", 4), deposit("10.1093/jcmc/zmag027", 22), deposit("10.1093/jcmc/zmag028", 25)];
  const sms = [
    { ...deposit("10.1177/20563051261510450"), "published-online": { "date-parts": [[2026, 11, 29]] } },
    { ...deposit("10.1177/20563051261515475", 2), title: ["Corrigendum to an article"] },
    deposit("10.1177/20563051261512536", 13), deposit("10.1177/20563051261512661", 15),
  ];
  const results = await collectFeed({ ...options, journals, reader: source => async url =>
    source === "OpenAlex" ? alex([]) : cross(url.includes("1083-6101") ? jcmc : sms) });
  const { status, articles } = feedSummary(journals, results, range);
  assert.deepEqual(status.map(j => j.count), [3, 4]);
  assert.equal(articles.length, 7);
  assert.deepEqual(articles.filter(a => a.correction).map(a => a.doi), ["10.1177/20563051261515475"]);
  assert.equal(articles.at(-1).publication_date, range.from);
});

test("partial pages, malformed replies, and empty results have distinct states", async () => {
  let pages = 0;
  const partial = await collectSource("OpenAlex", journal, range, async () => {
    if (pages++) throw new Error("HTTP 503");
    return alex([work(1)], 2);
  });
  assert.equal(partial.articles.length, 1);
  assert.equal(partial.error, "HTTP 503");
  const bad = await collectSource("Crossref", journal, range, async () => ({}));
  assert.match(bad.error, /Unexpected/);
  const empty = await collectSource("OpenAlex", journal, range, async () => alex([]));
  assert.deepEqual(empty, { articles: [] });
  const missing = await collectSource("Crossref", journal, range, async () => cross([deposit("10.9999/a1")], 2));
  assert.match(missing.error, /Missing next/);
});

test("failure at one journal does not hide another or appear as a successful zero", async () => {
  const journals = [journal, other];
  const results = await collectFeed({ ...options, journals, reader: source => async url => {
    if (url.includes("0021-9916")) throw new Error("Service unavailable");
    return source === "OpenAlex" ? alex([work(2)]) : cross([]);
  } });
  const { status, articles, loading } = feedSummary(journals, results, range);
  assert.ok(status[0].unavailable);
  assert.deepEqual(status[1].issues, []);
  assert.equal(articles[0].journal, other.name);
  assert.equal(loading, false);
});

test("cache covers shorter ranges, refresh bypasses cache, errors preserve dated matches", async () => {
  const data = new Map();
  const storage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
  let count = 0;
  const reader = source => async () => {
    count++;
    return source === "OpenAlex" ? alex([work(1), work(2, "2026-12-28")]) : cross([]);
  };
  const week = dateRange(7, range.to);
  await collectFeed({ ...options, reader, storage });
  const recent = await collectFeed({ ...options, reader, storage, range: week });
  assert.equal(count, 2);
  assert.equal(feedSummary([journal], recent, week).articles.length, 1);
  const failed = await collectFeed({ ...options, storage, refresh: true, reader: () => async () => { throw Error("offline"); } });
  const summary = feedSummary([journal], failed, range);
  assert.equal(summary.articles.length, 2);
  assert.match(summary.status[0].issues[0], /saved/);
  const success = await collectFeed({ ...options, reader, storage, refresh: true });
  assert.equal(count, 4);
  assert.deepEqual(feedSummary([journal], success, range).status[0].issues, []);
});

test("a canceled request never updates the feed or cache with late results", async () => {
  const controller = new AbortController();
  const updates = [];
  const writes = [];
  await collectFeed({ ...options, signal: controller.signal,
    onUpdate: data => updates.push(data), storage: { getItem() {}, setItem: key => writes.push(key) },
    reader: () => async () => { controller.abort(); return alex([work(3)]); },
  });
  assert.equal(updates.length, 1);
  assert.deepEqual(writes, []);
});

test("HTTP errors surface and long rate limits do not hang subsequent journals", async () => {
  const signal = new AbortController().signal;
  const read = createReader("Crossref", signal, async () => new Response(null, { status: 429, headers: { "Retry-After": "3600" } }));
  await assert.rejects(read("url"), /429/);
  await assert.rejects(read("url"), /pause/);
  const forbidden = createReader("OpenAlex", signal, async () => new Response(null, { status: 403 }));
  await assert.rejects(forbidden("url"), /HTTP 403/);
});

test("a transient provider error gets one retry", async () => {
  let count = 0;
  const read = createReader("OpenAlex", new AbortController().signal, async () =>
    ++count === 1 ? new Response(null, { status: 503, headers: { "Retry-After": "0.1" } }) : Response.json(alex([])));
  assert.deepEqual(await read("url"), alex([]));
  assert.equal(count, 2);
});

test("a timeout retries the same page once, including when reading its body", async () => {
  const requested = [];
  const read = createReader("Crossref", options.signal, async url => {
    requested.push(url);
    if (requested.length === 1) return { ok: true, json() { throw new DOMException("Slow", "TimeoutError"); } };
    return Response.json(cross([]));
  });
  const result = await collectSource("Crossref", journal, range, read);
  assert.deepEqual(result, { articles: [] });
  assert.equal(requested.length, 2);
  assert.equal(requested[1], requested[0]);
});

test("a persistently slow page is flagged and a cancelled check is never retried", async () => {
  const controller = new AbortController();
  let count = 0;
  const read = createReader("OpenAlex", controller.signal, async () => {
    count++;
    throw new DOMException("Slow", "TimeoutError");
  });
  const result = await collectSource("OpenAlex", journal, range, read);
  assert.equal(result.error, "Timed out");
  assert.equal(count, 2);
  const cancelled = createReader("OpenAlex", controller.signal, async () => {
    count++;
    controller.abort();
    throw new TypeError("Network disconnected");
  });
  await assert.rejects(cancelled("url"), { name: "AbortError" });
  assert.equal(count, 3);
});
