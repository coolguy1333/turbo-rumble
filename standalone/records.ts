/** Lap records for the standalone build — stored in this browser only. */
export interface LocalRecord {
  name: string;
  trackId: string;
  carId: string;
  laps: number;
  bots: number;
  bestLapMs: number;
  raceTimeMs: number;
  position: number;
  at: number;
}

const KEY = "wm-turbo-records-v1";

export function loadRecords(): LocalRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as LocalRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveRecord(r: LocalRecord) {
  try {
    const all = loadRecords();
    all.push(r);
    localStorage.setItem(KEY, JSON.stringify(all.slice(-300)));
  } catch {
    /* storage unavailable (private mode) – ignore */
  }
}

export function clearRecords() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
