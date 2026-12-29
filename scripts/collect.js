import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { collectionDay } from "../src/dates.js";
import { DEFAULT_JOURNALS as journals } from "../src/journals.js";
import { collectFeed } from "../src/feed.js";
import { SOURCES } from "../src/collector.js";
import { appendResults, collectionWindow, emptyArchive, validateArchive } from "../src/archive.js";

const path = process.argv[2] || "public/archive.json";
const archive = existsSync(path) ? validateArchive(JSON.parse(readFileSync(path, "utf8"))) : emptyArchive();
const range = collectionWindow(archive, journals, collectionDay());
console.log("Journal collection", range.from, "through", range.to);

async function publisherChecks() {
  try {
    const script = fileURLToPath(new URL("./rss.py", import.meta.url));
    const { stdout } = await promisify(execFile)("python3", [script, range.from, range.to],
      { timeout: 90000, maxBuffer: 8000000 });
    return JSON.parse(stdout);
  } catch {
    console.warn("Publisher checks unavailable.");
    return {};
  }
}

const [results, publishers] = await Promise.all([
  collectFeed({ journals, range, signal: AbortSignal.timeout(240000), onUpdate() {} }),
  publisherChecks(),
]);
let successful = 0;
let missing = 0;
for (const j of journals) {
  const row = results[j.issn];
  row.Publisher = publishers[j.short] || { articles: [], error: "Publisher check unavailable" };
  for (const source of SOURCES) {
    if (row[source]?.loading) row[source] = { articles: [], error: "Collection timed out" };
  }
  const ok = SOURCES.filter(s => !row[s].error).length;
  successful += ok;
  if (!ok) missing++;
  console.log(j.short, ...[...SOURCES, "Publisher"].map(s => s + "=" + (row[s].error || row[s].articles.length)));
}
if (!successful) throw new Error("All primary checks failed. Keeping the previous snapshot.");
const next = appendResults(archive, journals, results, range);
if (!next.articles.length) throw new Error("Empty initial collection");
next.articles.sort((a, b) => a.id.localeCompare(b.id));
mkdirSync(dirname(path), { recursive: true });
writeFileSync(path + ".tmp", JSON.stringify(next, null, 1) + "\n");
renameSync(path + ".tmp", path);
console.log(next.articles.length, "records,", next.articles.length - archive.articles.length, "new");
if (missing) console.warn("::warning::Both indexes unavailable for " + missing + " journals. Check the Journals tab.");
