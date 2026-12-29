import test from "node:test";
import assert from "node:assert/strict";
import { appendResults, combineArchives, collectionWindow, emptyArchive, validateArchive, needsCheck, toRis, weeklyArticles } from "../src/archive.js";
import { collectionDay, lastMonday, dateRange } from "../src/dates.js";
import { DEFAULT_JOURNALS, journalKey } from "../src/journals.js";

const j = DEFAULT_JOURNALS[1];
const key = journalKey(j.issn);
const work = (id, date) => ({ id, doi: id, publication_date: date, title: "Communication", authors: ["Alice Chen"] });
function collect(base, day, crossref, openAlex = { articles: [] }) {
  return appendResults(base, [j], {
    [j.issn]: { Crossref: { articles: crossref }, OpenAlex: openAlex },
  }, dateRange(90, day), day + "T00:00:00.000Z");
}

test("Monday editions use Hong Kong dates across year boundaries", () => {
  assert.equal(collectionDay(new Date("2026-12-27T16:00Z")), "2026-12-28");
  assert.equal(lastMonday("2027-01-03"), "2026-12-28");
  assert.equal(lastMonday("2027-01-04"), "2027-01-04");
});

test("backfill stays out of this week's list while late deposits enter exactly once", () => {
  const first = collect(emptyArchive(), "2026-12-28", [work("a", "2026-11-30"), work("b", "2026-12-22")]);
  assert.deepEqual(weeklyArticles(first.articles, "2026-12-28").map(a => a.id), ["b"]);
  const second = collect(first, "2026-12-29", [work("a", "2026-11-30"), work("c", "2026-12-09")]);
  const third = collect(second, "2027-01-01", [work("c", "2026-12-09")]);
  assert.equal(third.articles.length, 3);
  assert.deepEqual(weeklyArticles(third.articles, "2027-01-04").map(a => a.id), ["c"]);
  assert.deepEqual(weeklyArticles(third.articles, "2027-01-11"), []);
  assert.equal(third.articles[2].firstSeen, "2026-12-29");
});

test("outages preserve articles and last success while extending the next query", () => {
  assert.equal(collectionWindow(emptyArchive(), [j], "2026-12-28").from, "2026-09-30");
  const first = collect(emptyArchive(), "2026-12-28", [work("a", "2026-12-27")]);
  assert.equal(collectionWindow(first, [j], "2026-12-29").from, "2026-11-30");
  assert.equal(needsCheck(first, j, "2026-12-28"), false);
  const later = collect(first, "2027-01-15", [], { articles: [], error: "HTTP 503" });
  assert.equal(later.articles.length, 1);
  assert.equal(later.health[key].OpenAlex.success, first.updated);
  assert.equal(needsCheck(later, j, "2027-01-15"), true);
  assert.equal(collectionWindow(later, [j], "2027-01-16").from, "2026-11-30");
});

test("older snapshots cannot replace a newer result, DOI retains online date and OA", () => {
  const first = collect(emptyArchive(), "2026-12-28", [work("a", "2026-12-12")]);
  const later = collect(first, "2026-12-29", [], { articles: [{ ...work("a", "2026-12-25"), open_access: true }] });
  const combined = combineArchives(later, first);
  assert.equal(combined.articles[0].publication_date, "2026-12-12");
  assert.equal(combined.articles[0].open_access, true);
  assert.deepEqual(combined.articles[0].sources, ["Crossref", "OpenAlex"]);
  assert.equal(combined.health[key].Crossref.at, later.updated);
  assert.throws(() => validateArchive({ articles: [] }));
  assert.equal(validateArchive(combined).articles.length, 1);
});

test("RIS output creates one entry per selection with safe line breaks and DOI links", () => {
  const text = toRis([{ ...work("10.1000/a#b", "2026-12-12"), title: "A\nB" }, work("10.1000/b", "2026-12-09")]);
  assert.equal(text.match(/ER {2}-/g).length, 2);
  assert.match(text, /UR {2}- https:\/\/doi.org\/10.1000\/a%23b/);
  assert.match(text, /TI {2}- A B/);
  assert.match(text, /AU {2}- Alice Chen/);
});
