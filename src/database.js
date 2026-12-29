import { combineArchives, emptyArchive, validateArchive } from "./archive.js";

const ARCHIVE_URL = "https://raw.githubusercontent.com/binchen19/JCM-ScholarWire/scholarwire-data/archive.json";

// Keep reading preferences in this browser. Only fetch the shared bibliography.
export async function readPublicArchive(signal) {
  const response = await fetch(import.meta.env.DEV ? "/archive.json" : ARCHIVE_URL, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), cache: "no-cache",
  });
  if (!response.ok) throw new Error("Snapshot unavailable");
  return validateArchive(await response.json());
}

// Read, merge, and write in one transaction to keep simultaneous tabs from
// erasing each other's records. The database remains available between visits.
export function localArchive(incoming) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("scholarwire", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("library");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("library", incoming ? "readwrite" : "readonly");
      const store = tx.objectStore("library");
      const request = store.get("archive");
      let result;
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      request.onsuccess = () => {
        try {
          result = request.result ? validateArchive(request.result) : emptyArchive();
          if (incoming) {
            result = combineArchives(result, incoming);
            store.put(result, "archive");
          }
        } catch {
          tx.abort();
        }
      };
    };
  });
}
