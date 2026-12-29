import { useState } from "react";
import { DEFAULT_JOURNALS, hydrateJournal, journalError, journalKey } from "./journals.js";
import { SOURCES } from "./collector.js";
import { formatDate, collectionDay } from "./dates.js";
import { Icon } from "./Icons.jsx";

function SourceStatus({ source, check, loading }) {
  const success = check?.success && new Date(check.success);
  return <div className="source">
    <b>{source} {check && !check.error ? " · " + check.count : ""}</b>
    {check?.error && <small className="urgent">{check.error}</small>}
    <small>{success ? "Last success " + formatDate(collectionDay(success), false) + ", " +
      success.toLocaleTimeString("en-GB", { timeZone: "Asia/Hong_Kong", hour: "2-digit", minute: "2-digit" }) : loading ? "Checking…" : "No successful check yet"}</small>
    {check && !check.error && <small>{formatDate(check.from, false)} – {formatDate(check.to, false)}</small>}
  </div>;
}

export function Journals({ journals, update, health, loading, snapshotDate, articles, select }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const absent = DEFAULT_JOURNALS.filter(j => !journals.some(x => journalKey(x.issn) === journalKey(j.issn)));
  function add(entry) {
    const problem = journalError(entry, journals);
    setError(problem);
    if (problem) return;
    update([...journals, hydrateJournal({ color: "#365987", ...entry, issn: journalKey(entry.issn) })]);
    setAdding(false);
  }
  return <>
    <section className="page-title">
      <div><div className="eyebrow">Collection status</div><h1>Journals</h1></div>
      <button className="primary" onClick={() => { setAdding(!adding); setError(""); }}>
        <Icon name="plus" />Add journal
      </button>
    </section>
    <p className="note">The daily collection is scheduled for 07:17 Hong Kong time and covers the eight default journals. This browser checks additional journals when you visit. Source counts overlap. All times are in Hong Kong.</p>
    <p className="note">{snapshotDate ? "Latest scheduled archive · " + new Date(snapshotDate).toLocaleString("en-GB", { timeZone: "Asia/Hong_Kong" }) : loading ? "Checking the shared archive…" : "Scheduled archive unavailable"}</p>
    {adding && <form className="form" onSubmit={e => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      add({ name: fields.get("name").trim(), issn: fields.get("issn") });
    }}>
      <label>Journal name<input name="name" required /></label>
      <label>ISSN · separate print and online with a comma<input name="issn" placeholder="1077-6990, 2161-4326" required /></label>
      {error && <p className="urgent" role="alert">{error}</p>}
      {absent.length > 0 && <div className="actions">Restore
        {absent.map(j => <button type="button" key={j.issn} onClick={() => add(j)}>{j.short}</button>)}
      </div>}
      <div className="actions"><button className="primary">Add journal</button>
        <button type="button" onClick={() => setAdding(false)}>Cancel</button></div>
    </form>}
    {journals.map(j => {
      const id = journalKey(j.issn);
      const checks = health[id] || {};
      const num = articles.filter(a => a.issn === id).length;
      return <div className="journal row" key={id}>
        <div>
          <h3><button className="text" onClick={() => select(id)}>{j.name}</button></h3>
          <small>{j.issn.replaceAll(",", " · ")}</small>
          <div className="inline">
            <button className="text" onClick={() => select(id)}>{num} archived</button>
            {j.url && <a href={j.url} rel="noreferrer" target="_blank">Publisher <Icon size={12} name="open" /></a>}
          </div>
        </div>
        {SOURCES.map(s => <SourceStatus key={s} source={s} check={checks[s]} loading={loading} />)}
        {checks.Publisher ? <SourceStatus source="RSS" check={checks.Publisher} loading={loading} /> :
          <small>{j.url ? "No RSS check available" : "Browser only"}</small>}
        <button className="plain" aria-label={"Remove " + j.name} onClick={() => {
          if (window.confirm("Stop tracking “" + j.name + "”? Saved articles will remain in your reading list.")) {
            update(journals.filter(x => x.issn !== j.issn));
          }
        }}><Icon name="close" /></button>
      </div>;
    })}
    {!journals.length && <p className="empty">Add a journal or restore one of the default titles.</p>}
  </>;
}
