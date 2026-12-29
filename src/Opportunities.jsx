import { useState } from "react";
import { daysUntil, formatDate } from "./dates.js";
import { Icon } from "./Icons.jsx";

const inputFields = {
  Conference: [
    ["name", "Short name", "text", true], ["fullName", "Conference name", "text", true],
    ["location", "Location"], ["dates", "Event dates", "text", false, "June 3–7, 2027"],
    ["startDate", "Start date", "date"], ["cfpDeadline", "Submission deadline", "date"],
    ["cfpNote", "Submission details"], ["url", "Website", "url"],
  ],
  CFP: [
    ["title", "Title", "text", true], ["venue", "Journal or venue"], ["deadline", "Deadline", "date"],
    ["url", "Website", "url"],
  ],
};

function OpportunityForm({ kind, save, cancel }) {
  return <form className="form" onSubmit={event => {
    event.preventDefault();
    save({ ...Object.fromEntries(new FormData(event.currentTarget)), id: Date.now() });
  }}>
    {kind === "CFP" && <label>Type<select name="type">
      {["Special Issue", "Workshop", "Fellowship", "Other"].map(t => <option key={t}>{t}</option>)}
    </select></label>}
    {inputFields[kind].map(([key, name, type = "text", required, placeholder]) =>
      <label key={key}>{name}{required && " *"}<input name={key} required={required}
        placeholder={placeholder} type={type} /></label>)}
    <div className="actions"><button className="primary">Save</button>
      <button type="button" onClick={cancel}>Cancel</button></div>
  </form>;
}

export function Opportunities({ conferences, setConferences, cfps, setCfps, start = "Conference" }) {
  const [kind, setKind] = useState(start);
  const [filter, setFilter] = useState("Upcoming");
  const [adding, setAdding] = useState(false);
  const conf = kind === "Conference";
  const items = conf ? conferences : cfps;
  const update = conf ? setConferences : setCfps;
  const date = item => daysUntil(conf ? item.startDate : item.deadline);
  const filtered = items.filter(item => filter === "All" || (date(item) >= 0) === (filter === "Upcoming"))
    .sort((a, b) => filter === "Past" ? date(b) - date(a) : date(a) - date(b));
  return <>
    <section className="page-title">
      <div><div className="eyebrow">Calendar</div><h1>Opportunities</h1></div>
      <button className="primary" onClick={() => setAdding(!adding)}><Icon name="plus" />Add {kind}</button>
    </section>
    <div className="toolbar">
      <div className="segmented">{["Conference", "CFP"].map(k =>
        <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setAdding(false); }}>
          {k === "Conference" ? "Conferences" : "Calls for papers"}
        </button>)}</div>
      <select value={filter} aria-label="Event dates" onChange={e => setFilter(e.target.value)}>
        {["Upcoming", "Past", "All"].map(f => <option key={f}>{f}</option>)}
      </select>
    </div>
    {adding && <OpportunityForm kind={kind} save={item => {
      update([...items, item]); setAdding(false); setFilter("All");
    }} cancel={() => setAdding(false)} />}
    <p className="note">Manually maintained. Check submission times and deadlines with the organizer.</p>
    {filtered.map(item => {
      const deadline = conf ? item.cfpDeadline : item.deadline;
      const days = daysUntil(deadline);
      const name = conf ? item.fullName : item.title;
      return <div className="event row" key={item.id}>
        <div className="event-code">{conf ? item.name : item.type}</div>
        <div className="grow">
          <h3>{/^https?:\/\//i.test(item.url)
            ? <a href={item.url} target="_blank" rel="noreferrer">{name} <Icon name="open" size={14} /></a> : name}</h3>
          <p>{conf ? [item.dates || formatDate(item.startDate), item.location, item.cfpNote].filter(Boolean).join(" · ") : item.venue}</p>
        </div>
        <div className={days >= 0 && days <= 30 ? "urgent" : ""}>
          {days < 0 ? "Closed" : days === 0 ? "Due today" : deadline ? "Due" : "Deadline TBA"}
          {deadline && <strong>{formatDate(deadline)}</strong>}
        </div>
        <button className="plain" aria-label={"Remove " + name} onClick={() => {
          if (window.confirm("Remove “" + name + "” from your calendar?")) update(items.filter(i => i.id !== item.id));
        }}><Icon name="close" /></button>
      </div>;
    })}
    {!filtered.length && <p className="empty">No events match that selection.</p>}
  </>;
}
