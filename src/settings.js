import { useState } from "react";

export const RANGES = ["7", "14", "30", "60", "90"];

function readSetting(key, fallback, valid) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (valid(saved)) return saved;
  } catch { /* Invalid or inaccessible settings should not prevent opening the app. */ }
  return fallback;
}

// Write only after an explicit change. Opening a new version must not overwrite
// existing browser data with a fallback if reading it failed.
export function useSetting(key, fallback, valid, onError) {
  const [value, setValue] = useState(() => readSetting(key, fallback, valid));
  function save(next) {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      onError("Browser storage is unavailable or full. Changes may be lost when you close this page.");
    }
  }
  return [value, save];
}
