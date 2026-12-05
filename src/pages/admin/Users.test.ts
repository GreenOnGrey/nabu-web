import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { EffectiveAccess } from "../../api/types";
import { syncUserAccess } from "./Users";

describe("user groups", () => {
  it("FTR.NAB.CMN-0007 ACC-10 refreshes every view derived from the groups after a successful change", () => {
    const qc = new QueryClient();
    const key = ["admin", "user-access", "u1"];
    const access = { groups: [{ id: "g2", name: "Legal" }] } as EffectiveAccess;
    const setQueryData = vi.spyOn(qc, "setQueryData");
    const invalidateQueries = vi.spyOn(qc, "invalidateQueries");

    syncUserAccess(qc, "u1", key, access);

    expect(setQueryData).toHaveBeenCalledWith(key, access);
    expect(invalidateQueries.mock.calls.map(([options]) => options?.queryKey)).toEqual([
      ["admin", "users"],
      ["admin", "user", "u1"],
      ["admin", "channels"],
      ["admin", "groups"],
    ]);
  });
});
