import { useEffect, useMemo, useState } from "react";
import { collectionDay, daysUntil } from "./dates.js";
import { collectFeed } from "./feed.js";
import { appendResults, collectionWindow, combineArchives, emptyArchive, needsCheck } from "./archive.js";
import { localArchive, readPublicArchive } from "./database.js";

export function useFeed(journals) {
  const [today, setToday] = useState(collectionDay);
  const [manual, setManual] = useState(null);
  const [state, setState] = useState({ archive: emptyArchive(), loading: true, notices: [] });

  useEffect(() => {
    const update = () => setToday(collectionDay());
    window.addEventListener("focus", update);
    const timer = setInterval(update, 60000);
    return () => {
      window.removeEventListener("focus", update);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function sync() {
      const notices = [];
      let archive = emptyArchive();
      let snapshotDate = null;
      const publish = (loading, current = archive) => {
        if (!signal.aborted) setState({ archive: current, notices: [...notices], snapshotDate, loading });
      };
      try {
        archive = await localArchive();
      } catch {
        notices.push("Local archive unavailable. This session can still check the journals.");
      }
      if (signal.aborted) return;
      publish(true);
      try {
        const snapshot = await readPublicArchive(signal);
        snapshotDate = snapshot.updated;
        archive = combineArchives(archive, snapshot);
        if (daysUntil(today, collectionDay(new Date(snapshotDate))) > 1) {
          notices.push("The scheduled archive is behind. Check the latest results under Journals.");
        }
      } catch {
        if (signal.aborted) return;
        notices.push("The shared archive is unavailable. Using this browser’s records and journal checks.");
      }
      if (signal.aborted) return;
      const force = manual?.journals === journals && manual.today === today;
      const pending = journals.filter(j => force || needsCheck(archive, j, today));
      if (pending.length) {
        const range = collectionWindow(archive, pending, today);
        const results = await collectFeed({
          journals: pending, range, signal,
          onUpdate: progress => {
            // Only use finished pages for the preview. Persist once at the end.
            if (!signal.aborted) publish(true, appendResults(archive, pending, progress, range));
          },
        });
        if (signal.aborted) return;
        archive = appendResults(archive, pending, results, range);
      }
      try {
        archive = await localArchive(archive);
      } catch {
        notices.push("Could not save a local copy of the articles.");
      }
      publish(false);
    }
    const timer = setTimeout(() => sync().catch(() => {
      if (!signal.aborted) setState(prev => ({
        ...prev, loading: false, notices: ["Check interrupted. Refresh to retry."],
      }));
    }), 100);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [journals, manual, today]);

  const articles = useMemo(() => state.archive.articles
    .filter(a => a.publication_date <= today)
    .sort((a, b) => b.publication_date.localeCompare(a.publication_date) || a.id.localeCompare(b.id)),
  [state.archive, today]);

  return {
    ...state, today, articles, health: state.archive.health,
    refresh: () => setManual({ today, journals }),
  };
}
