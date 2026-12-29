export const DEFAULT_JOURNALS = [
  { name: "Journal of Communication", issn: "0021-9916,1460-2466", color: "#496684", short: "JoC", url: "https://academic.oup.com/joc/advance-articles" },
  { name: "Political Communication", issn: "1058-4609,1091-7675", color: "#a4453d", short: "PolComm", url: "https://www.tandfonline.com/toc/upcp20/latest" },
  { name: "Intl Journal of Press/Politics", issn: "1940-1612,1940-1620", color: "#167466", short: "IJPP", url: "https://journals.sagepub.com/toc/hij/0/0" },
  { name: "Digital Journalism", issn: "2167-0811,2167-082X", color: "#986421", short: "DJ", url: "https://www.tandfonline.com/toc/rdij20/latest" },
  { name: "New Media & Society", issn: "1461-4448,1461-7315", color: "#a54a26", short: "NMS", url: "https://journals.sagepub.com/toc/nms/0/0" },
  { name: "Information, Communication & Society", issn: "1369-118X,1468-4462", color: "#695183", short: "ICS", url: "https://www.tandfonline.com/toc/rics20/latest" },
  { name: "Journal of Computer-Mediated Communication", issn: "1083-6101", color: "#2a6292", short: "JCMC", url: "https://academic.oup.com/jcmc/issue" },
  { name: "Social Media + Society", issn: "2056-3051", color: "#346840", short: "SM+S", url: "https://journals.sagepub.com/home/sms" },
];

// The first releases saved just the print or the electronic ISSN. Expand known
// aliases at query time without adding back journals the reader has removed.
export function journalIssns(value) {
  const numbers = value.split(",").map(part => {
    const raw = part.trim().toUpperCase();
    if (!/^\d{4}-?\d{3}[\dX]$/.test(raw)) return null;
    const digits = raw.replace("-", "");
    const sum = [...digits].reduce((s, n, i) => s + (n === "X" ? 10 : Number(n)) * (8 - i), 0);
    return sum % 11 === 0 ? digits.slice(0, 4) + "-" + digits.slice(4) : null;
  });
  if (numbers.includes(null)) return [];
  const ids = [...new Set(numbers)];
  const known = DEFAULT_JOURNALS.find(j => ids.every(id => j.issn.split(",").includes(id)));
  return known ? known.issn.split(",") : ids;
}

export function journalError({ name, issn }, journals) {
  if (!name.trim()) return "Enter a journal name.";
  const ids = journalIssns(issn);
  if (!ids.length) return "Check the ISSN and its last digit. Separate print and online ISSNs with a comma.";
  for (const journal of journals) {
    if (journal.name.trim().toLowerCase() === name.trim().toLowerCase()
        || journalIssns(journal.issn).some(id => ids.includes(id))) {
      return journal.name + " is already on your list.";
    }
  }
  return "";
}

export const journalKey = issn => journalIssns(issn).sort().join(",") || issn;

export function hydrateJournal(journal) {
  const match = DEFAULT_JOURNALS.find(j => journalKey(j.issn) === journalKey(journal.issn));
  if (match) return { ...journal, ...match, name: journal.name };
  return { ...journal, short: journal.name };
}
