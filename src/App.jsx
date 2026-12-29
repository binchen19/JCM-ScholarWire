import { useMemo, useState } from "react";
import { DEFAULT_JOURNALS, hydrateJournal, journalKey } from "./journals.js";
import { DEFAULT_CONFERENCES } from "./conferences.js";
import { RANGES, useSetting } from "./settings.js";
import { useFeed } from "./useFeed.js";
import { dateRange, daysUntil, formatDate, lastMonday, offsetDay } from "./dates.js";
import { articleLink, toRis, weeklyArticles } from "./archive.js";
import { SOURCES } from "./collector.js";
import { Icon } from "./Icons.jsx";
import { Journals } from "./Journals.jsx";
import { Opportunities } from "./Opportunities.jsx";

const tabs = ["This week", "All articles", "Reading list", "Journals", "Opportunities"];
const list = data => Array.isArray(data) && data.every(item => item && typeof item === "object");
const flags = data => !!data && typeof data === "object" && !Array.isArray(data);

function exportItems(articles) {
  const url = URL.createObjectURL(new Blob([toRis(articles)], { type: "application/x-research-info-systems" }));
  const link = document.createElement("a");
  link.download = "ScholarWire.ris";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function Article({ item, journal, saved, read, onSave, onRead }) {
  const url = articleLink(item);
  const title = item.title || item.doi || "Untitled publication";
  return <article className={read ? "reviewed" : ""}>
    <div className="meta">
      <span className="journal-name" style={{ "--journal": journal?.color || "#226859" }}>
        {journal?.name || item.journal}
      </span>
      <time dateTime={item.publication_date}>{formatDate(item.publication_date)}</time>
      {item.open_access && <span className="oa">Open access</span>}
      {item.correction && <span className="tag">Correction</span>}
    </div>
    <h2><a href={url} target="_blank" rel="noreferrer">{title}</a></h2>
    <p className="authors" title={item.authors.join(", ")}>{item.authors.slice(0, 5).join(", ")}
      {item.authors.length > 5 && " +" + (item.authors.length - 5)}</p>
    <div className="article-actions">
      <button aria-pressed={!!saved} onClick={onSave} title={saved ? "Remove bookmark" : "Add bookmark"}>
        <Icon name="bookmark" filled={!!saved} size={16} />{saved ? "Saved" : "Save"}
      </button>
      <button aria-pressed={!!read} onClick={onRead} title={read ? "Mark unread" : "Mark as read"}>
        <Icon name="check" size={16} />{read ? "Read" : "Mark read"}
      </button>
      {url && <a href={url} rel="noreferrer" target="_blank">View article <Icon name="open" size={15} /></a>}
    </div>
  </article>;
}

function Sidebar({ items, journals, journalFilter, choose, changeTab, deadlines }) {
  return <aside>
    <div className="aside-head"><h3>By journal</h3><button className="text" onClick={() => changeTab("Journals")}>Manage</button></div>
    <div className="breakdown">
      {journals.map(j => {
        const key = journalKey(j.issn);
        return <button key={key} aria-pressed={key === journalFilter} onClick={() => choose(key === journalFilter ? "" : key)}>
          <i style={{ background: j.color }} /><span>{j.name}</span><b>{items.filter(a => a.issn === key).length}</b>
        </button>;
      })}
    </div>
    {deadlines.length > 0 && <section className="deadlines">
      <div className="aside-head"><h3>Upcoming deadlines</h3><Icon name="calendar" size={19} /></div>
      {deadlines.slice(0, 3).map(d =>
        <button key={d.kind + d.id} onClick={() => changeTab("Opportunities", d.kind)}>
          <time>{formatDate(d.date, false)}</time><span>{d.title}</span><Icon name="chevron" size={14} />
        </button>)}
      <button className="text" onClick={() => changeTab("Opportunities")}>All opportunities <Icon name="arrow" /></button>
    </section>}
  </aside>;
}

function Papers({ tab, items, journals, today, loading, deadlines, changeTab, initialJournal, setError }) {
  const [saved, setSaved] = useSetting("jcm-saved-v1", {}, flags, setError);
  const [read, setRead] = useSetting("jcm-read-v1", {}, flags, setError);
  const [range, setRange] = useSetting("jcm-range", "all", d => [...RANGES, "all"].includes(d), setError);
  const [journal, setJournal] = useState(initialJournal);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(tab === "Reading list" ? "Saved" : "Everything");
  const [end, setEnd] = useState("");
  const [limit, setLimit] = useState(40);
  const weekly = tab === "This week";
  const reading = tab === "Reading list";
  const active = useMemo(() => new Map(journals.map(j => [journalKey(j.issn), j])), [journals]);
  const weekEnd = end || today;
  const period = dateRange(7, weekEnd);
  const cutoff = range === "all" ? "" : dateRange(range, today).from;
  const input = query.toLowerCase().trim();
  const base = items.filter(a => reading ? saved[a.id] || read[a.id] : active.has(a.issn));
  const windowItems = weekly ? weeklyArticles(base, weekEnd) : reading ? base : base.filter(a => a.publication_date >= cutoff);
  const searched = windowItems.filter(a => (!input || [a.title, a.doi, a.journal, ...a.authors]
    .some(value => value?.toLowerCase().includes(input))));
  const subsets = {
    Everything: searched,
    Unread: searched.filter(a => !read[a.id]),
    Saved: searched.filter(a => saved[a.id]),
    Read: searched.filter(a => read[a.id]),
  };
  const selected = !reading || base.some(a => a.issn === journal) ? journal : "";
  const matched = subsets[filter].filter(a => !selected || a.issn === selected);
  const filters = reading ? ["Everything", "Saved", "Read"] : ["Everything", "Unread", "Saved"];
  const monday = lastMonday(today);
  const changeJournal = value => { setJournal(value); setLimit(40); };
  function toggle(data, set, id) {
    const copy = { ...data };
    if (copy[id]) delete copy[id];
    else copy[id] = Date.now();
    set(copy);
  }
  function markVisible() {
    const next = { ...read };
    for (const item of matched.slice(0, limit)) next[item.id] ||= Date.now();
    setRead(next);
  }
  return <>
    <section className="page-title">
      <div>
        <div className="eyebrow">{weekly ? "Weekly digest" : reading ? "Your library" : "Publication archive"}</div>
        <h1>{weekly && end ? "Monday edition" : tab}</h1>
        <p className="subtitle">{weekly
          ? formatDate(period.from, period.from.slice(0, 4) !== period.to.slice(0, 4)) + " – " + formatDate(weekEnd) +
            "  ·  " + windowItems.length + " discoveries"
          : reading ? "Your bookmarks and reading history on this device."
          : base.length + " publications collected across " + journals.length + " journals"}</p>
      </div>
      {weekly ? <select aria-label="Digest edition" value={end} onChange={e => { setEnd(e.target.value); setLimit(40); }}>
        <option value="">Latest 7 days</option>
        {Array.from({ length: 12 }, (_, i) => offsetDay(monday, -7 * i)).map(d =>
          <option value={d} key={d}>Monday · {formatDate(d)}</option>)}
      </select> : !reading ? <select aria-label="Publication window" value={range} onChange={e => { setRange(e.target.value); setLimit(40); }}>
        <option value="all">All dates</option>{RANGES.map(n => <option key={n} value={n}>Past {n} days</option>)}
      </select> : <button className="primary" disabled={!matched.length} onClick={() => exportItems(matched)}>
        <Icon name="download" />Export RIS ({matched.length})</button>}
    </section>
    <div className={reading ? "reader solo" : "reader"}>
      <div className="main-column">
        <div className="search">
          <label><Icon name="search" size={19} /><input type="search" value={query} aria-label="Search articles"
            placeholder="Search titles, authors, or DOIs" onChange={e => { setQuery(e.target.value); setLimit(40); }} /></label>
          <select aria-label="Journal" value={selected} onChange={e => changeJournal(e.target.value)}>
            <option value="">All journals</option>
            {[...new Map((reading ? base : journals).map(j => [
              journalKey(j.issn), j.name || j.journal,
            ]))].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </div>
        <div className="filter-row">
          <div className="filters">{filters.map(f => <button key={f} aria-pressed={filter === f}
            onClick={() => { setFilter(f); setLimit(40); }}>
            {f === "Everything" ? "All" : f} <span>{subsets[f].filter(a => !selected || selected === a.issn).length}</span>
          </button>)}</div>
          {!!matched.slice(0, limit).some(a => !read[a.id]) && <button className="text bulk" onClick={markVisible}>
            <Icon name="check" />Mark shown as read
          </button>}
        </div>
        {matched.slice(0, limit).map(a => <Article key={a.id} item={a} journal={active.get(a.issn)}
          read={read[a.id]} saved={saved[a.id]} onRead={() => toggle(read, setRead, a.id)}
          onSave={() => toggle(saved, setSaved, a.id)} />)}
        {matched.length > limit && <button className="more" onClick={() => setLimit(limit + 40)}>
          Show more · {matched.length - limit} remaining</button>}
        {!matched.length && <div className="empty">
          {loading ? "Checking journal sources…" : query || journal || filter !== "Everything"
            ? "No publications match these filters." : reading
            ? "Save an article or mark it as read to find it here." : weekly
            ? "No discoveries available for this week." : "No publications available in this window."}
          {!loading && tab !== "All articles" && <button onClick={() => changeTab("All articles")}>Browse all articles <Icon name="arrow" /></button>}
        </div>}
      </div>
      {!reading && <Sidebar journals={journals} journalFilter={journal} choose={changeJournal} items={subsets[filter]}
        changeTab={changeTab} deadlines={deadlines} />}
    </div>
  </>;
}

export default function App() {
  const [error, setError] = useState("");
  const [stored, setJournals] = useSetting("jcm-journals", DEFAULT_JOURNALS,
    data => list(data) && data.every(j => typeof j.issn === "string" && typeof j.name === "string"), setError);
  const journals = useMemo(() => [...new Map(stored.map(j => [journalKey(j.issn), hydrateJournal(j)])).values()], [stored]);
  const [conferences, setConferences] = useSetting("jcm-conf-v8", DEFAULT_CONFERENCES, list, setError);
  const [cfps, setCfps] = useSetting("jcm-cfps-v8", [], list, setError);
  const [page, setPage] = useState({ tab: "This week", journal: "", kind: "Conference" });
  const { tab, kind, journal } = page;
  const { articles, health, refresh, today, snapshotDate, notices, loading } = useFeed(journals);
  const incomplete = journals.filter(j => SOURCES.some(s => !health[journalKey(j.issn)]?.[s]?.success || health[journalKey(j.issn)][s].error));
  const deadlines = [
    ...conferences.map(c => ({ date: c.cfpDeadline, title: c.name, id: c.id, kind: "Conference" })),
    ...cfps.map(c => ({ date: c.deadline, title: c.title, id: c.id, kind: "CFP" })),
  ].filter(d => d.date && daysUntil(d.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));

  function changeTab(tab, kind = "Conference", journal = "") {
    setPage({ tab, kind, journal });
    window.scrollTo(0, 0);
  }
  return <>
    <header><div className="wrap masthead">
      <div className="brand"><img src="/favicon.svg" width="39" height="39" alt="" />
        <span>ScholarWire</span><em>JCM</em></div>
      <div className="mast-right">
        <span aria-live="polite"><i className={loading ? "pulse" : incomplete.length ? "amber" : ""} />
          {loading ? "Checking journals" : incomplete.length ? "Partial coverage" : journals.length + " journals checked"}</span>
        <button onClick={refresh} disabled={loading || !journals.length}><Icon name="refresh" />Refresh</button>
      </div>
    </div>
    <nav className="wrap" aria-label="Main">{tabs.map(t => <button key={t} aria-current={tab === t ? "page" : undefined}
      onClick={() => changeTab(t)}>{t}</button>)}</nav></header>
    <main className="wrap">
      {error && <div className="notice" role="alert">{error}</div>}
      {!loading && (notices.length > 0 || incomplete.length > 0) && <div className="notice" role="status">
        {notices.join(" ")} {incomplete.length > 0 && "Incomplete checks for " + incomplete.map(j => j.short).join(", ") + "."}
        {tab !== "Journals" && <button className="text" onClick={() => changeTab("Journals")}>See details <Icon name="arrow" /></button>}
      </div>}
      {tab === "Opportunities" ? <Opportunities {...{ conferences, setConferences, cfps, setCfps }} start={kind} />
        : tab === "Journals" ? <Journals {...{ journals, health, loading, snapshotDate, articles }} update={setJournals}
          select={id => changeTab("All articles", "Conference", id)} />
        : <Papers key={tab} {...{ tab, journals, today, deadlines, loading, changeTab, setError }} items={articles} initialJournal={journal} />}
    </main>
    <footer className="wrap"><span>ScholarWire · Journalism, Communication &amp; Media</span>
      <span>OpenAlex &amp; Crossref · Built by Bin Chen</span></footer>
  </>;
}
