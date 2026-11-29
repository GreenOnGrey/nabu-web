import { describe, expect, it } from "vitest";
import type { CommUsageDay } from "../../api/types";
import { meetingsSeries } from "./commUsage";

const day = (records: number, minutes: number): CommUsageDay => ({
  day: "2026-10-01", costCollect: 0, costCompact: 0, messages: 0, created: 0,
  levels: { day: 0, week: 0, month: 0, thread: 0, meeting: 0 }, meetings: { records, minutes },
});

// FTR.NAB.MEM-0003 R8, design §3.6: the fourth chart of the usage — bars of the recordings and a line of the minutes.
describe("FTR.NAB.MEM-0003 R8: the chart of the recordings of meetings", () => {
  it("draws the records as bars and the minutes as a line on the right axis", () => {
    const series = meetingsSeries([day(2, 90), day(0, 0), day(1, 35)], { records: "Записи встреч", minutes: "Минуты" });
    expect(series).toHaveLength(2);
    expect(series[0]).toMatchObject({ id: "meeting-records", kind: "bar", values: [2, 0, 1] });
    expect(series[0].axis).toBeUndefined();
    expect(series[1]).toMatchObject({ id: "meeting-minutes", kind: "line", axis: "right", values: [90, 0, 35] });
  });
});
