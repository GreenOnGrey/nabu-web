import { describe, expect, it } from "vitest";
import { SUBORDINATES_STORAGE_KEY, readFlag, writeFlag } from "./commitmentsStorage";

const storage = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => { data[k] = v; },
    data,
  };
};

// FTR.NAB.MEM-0002 R5: the filter «Subordinates» of the chat panel is remembered in the browser and changes only
// the list.
describe("FTR.NAB.MEM-0002 R5: the filter of the chat panel", () => {
  it("keeps the key and the default off", () => {
    expect(SUBORDINATES_STORAGE_KEY).toBe("nabu-chat-commitments-subordinates");
    expect(readFlag(storage(), SUBORDINATES_STORAGE_KEY, "on", false)).toBe(false);
    expect(readFlag(storage({ [SUBORDINATES_STORAGE_KEY]: "on" }), SUBORDINATES_STORAGE_KEY, "on", false)).toBe(true);
  });

  it("remembers a choice and survives a blocked storage", () => {
    const s = storage();
    writeFlag(s, SUBORDINATES_STORAGE_KEY, "on", true);
    expect(s.data[SUBORDINATES_STORAGE_KEY]).toBe("on");
    writeFlag(s, SUBORDINATES_STORAGE_KEY, "on", false);
    expect(s.data[SUBORDINATES_STORAGE_KEY]).toBe("off");
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readFlag(blocked, SUBORDINATES_STORAGE_KEY, "on", false)).toBe(false);
    expect(() => writeFlag(blocked, SUBORDINATES_STORAGE_KEY, "on", true)).not.toThrow();
  });
});
