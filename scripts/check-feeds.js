import process from "node:process";
import { dateRange } from "../src/dates.js";
import { DEFAULT_JOURNALS as journals } from "../src/journals.js";
import { collectFeed, feedSummary } from "../src/feed.js";

const days = Number(process.argv[2] || 30);
if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error("Choose 1–90 days.");
const range = dateRange(days);
console.log("Checking default journals from", range.from, "through", range.to);
const results = await collectFeed({
  journals, range, signal: new AbortController().signal, onUpdate() {},
});
const { status, articles } = feedSummary(journals, results, range);
console.table(status.map(({ name, issn, count, issues }) => {
  const { OpenAlex, Crossref } = results[issn];
  return {
    journal: name,
    OpenAlex: OpenAlex.error || OpenAlex.articles.length,
    Crossref: Crossref.error || Crossref.articles.length,
    unique: count || (issues.length ? "incomplete" : 0),
    latest: articles.find(a => a.issn === issn)?.publication_date || "—",
  };
}));
if (status.some(j => j.issues.length)) process.exitCode = 1;
