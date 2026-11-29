// The choice of the panel «Commitments» that outlives a reload (FTR.NAB.MEM-0002 R5, design §3.3): the fold of the
// panel and the filter «Subordinates» live in the browser only — they change the list, never the collection.
export const PANEL_STORAGE_KEY = "nabu-chat-commitments";
export const SUBORDINATES_STORAGE_KEY = "nabu-chat-commitments-subordinates";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

/** A stored choice, or `fallback` when the storage is empty or blocked. */
export function readFlag(storage: ReadStorage | undefined, key: string, on: string, fallback: boolean): boolean {
  if (!storage) return fallback;
  try {
    const v = storage.getItem(key);
    return v === null ? fallback : v === on;
  } catch {
    return fallback;
  }
}

/** Remembers a choice; a blocked storage keeps the choice for this page only. */
export function writeFlag(storage: WriteStorage | undefined, key: string, on: string, value: boolean): void {
  if (!storage) return;
  try {
    storage.setItem(key, value ? on : "off");
  } catch { /* not remembered */ }
}

/** The browser storage or nothing: a page without it still works. */
export function pageStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
