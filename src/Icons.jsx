const paths = {
  refresh: "M20 10a8 8 0 1 0-1.7 7M20 4v6h-6",
  bookmark: "M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z",
  check: "m5 12 4 4L19 6",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  open: "M6 18 18 6M7 6h11v11",
  arrow: "M3 12h17m-6-6 6 6-6 6",
  calendar: "M3 6h18v15H3zM3 10h18M7 3v5M17 3v5",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M4 12h16M12 4v16",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2",
  chevron: "M9 6l6 6-6 6",
};

export function Icon({ name, size = 17, filled = false }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}
    fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
