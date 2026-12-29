// A publisher's date is a calendar day. Never convert it to the reader's
// time zone via new Date("YYYY-MM-DD") before displaying or comparing it.
export function localDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(n => String(n).padStart(2, "0")).join("-");
}

export function dateRange(days, to = localDay()) {
  const start = new Date(to);
  start.setUTCDate(start.getUTCDate() - Number(days) + 1);
  return { from: start.toISOString().slice(0, 10), to };
}

export function daysUntil(date, today = localDay()) {
  return date ? (Date.parse(date) - Date.parse(today)) / 86400000 : Infinity;
}

const monthDay = { month: "short", day: "numeric", timeZone: "UTC" };
const shortDate = new Intl.DateTimeFormat("en-US", monthDay);
const fullDate = new Intl.DateTimeFormat("en-US", { ...monthDay, year: "numeric" });

export function formatDate(date, showYear = true) {
  if (!date) return "—";
  const time = Date.parse(date);
  if (!Number.isFinite(time)) return "—";
  return (showYear ? fullDate : shortDate).format(time);
}

const hongKong = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Hong_Kong",
});

export function collectionDay(when = new Date()) {
  return hongKong.format(when);
}

export function offsetDay(day, n) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

export function lastMonday(day) {
  return offsetDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}
