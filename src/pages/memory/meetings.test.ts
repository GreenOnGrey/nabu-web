import { describe, expect, it } from "vitest";
import type { MeetingProposal } from "../../api/types";
import {
  MEETING_MAX_BYTES, confirmPayload, durationText, meetingFileProblem, meetingTitle, proposalDraft, queueMinutes,
} from "./meetings";

const proposal = (p: Partial<MeetingProposal>): MeetingProposal => ({
  index: 0, text: "Прислать смету", owe: "person", personName: "Мария Петрова", due: "2026-11-20", at: 754,
  saved: false, skipped: false, ...p,
});

// FTR.NAB.MEM-0003: the web side of the recordings of meetings — the limits of the form, the cards of the
// proposals and the moment of the recording.
describe("FTR.NAB.MEM-0003 in the web", () => {
  it("R1: the file is checked before it is sent — the format, the size and the duration", () => {
    expect(meetingFileProblem({ name: "plan.m4a", type: "audio/mp4", size: 400 * 1024 * 1024 }, 7200)).toBeNull();
    expect(meetingFileProblem({ name: "talk.mp4", type: "video/mp4", size: 1024 }, null)).toBe("format");
    expect(meetingFileProblem({ name: "scan.pdf", type: "application/pdf", size: 1024 }, null)).toBe("format");
    expect(meetingFileProblem({ name: "long.m4a", type: "audio/mp4", size: MEETING_MAX_BYTES + 1 }, 60)).toBe("size");
    expect(meetingFileProblem({ name: "three-hours.wav", type: "audio/wav", size: 1024 }, 3 * 60 * 60)).toBe("duration");
    // a browser that does not know the duration leaves it to the server
    expect(meetingFileProblem({ name: "long.m4a", type: "audio/mp4", size: 1024 }, Number.NaN)).toBeNull();
    expect(meetingTitle("Планёрка по релизу 2.3.m4a")).toBe("Планёрка по релизу 2.3");
  });

  it("R5: a proposal is edited and the confirmed list names the person by id or by name", () => {
    const first = proposalDraft(proposal({}));
    expect(first).toMatchObject({ index: 0, text: "Прислать смету", owe: "person", personName: "Мария Петрова", due: "2026-11-20", selected: true });
    const byName = confirmPayload([{ ...first, personId: "", personName: "Мария Петрова" }]);
    expect(byName.items).toEqual([{ proposalIndex: 0, text: "Прислать смету", owe: "person", personName: "Мария Петрова", due: "2026-11-20" }]);
    const byId = confirmPayload([{ ...first, personId: "p1", personName: "Мария Петрова" }]);
    expect(byId.items[0]).toMatchObject({ personId: "p1" });
    expect(byId.items[0].personName).toBeUndefined();
    // «I owe» carries no person, and the direction «subordinate» is never sent
    const mine = proposalDraft(proposal({ index: 1, owe: "mine", personName: "", due: undefined }));
    const payload = confirmPayload([{ ...mine, personId: "p1", personName: "Мария Петрова" }]);
    expect(payload.items).toEqual([{ proposalIndex: 1, text: "Прислать смету", owe: "mine" }]);
  });

  it("R5: an unselected or empty proposal is not saved", () => {
    const p = proposalDraft(proposal({}));
    expect(confirmPayload([{ ...p, selected: false }]).items).toEqual([]);
    expect(confirmPayload([{ ...p, text: "   " }]).items).toEqual([]);
  });

  it("R2, R7: the estimate of the queue and the time of a moment", () => {
    expect(durationText(754)).toBe("12:34");
    expect(durationText(2700)).toBe("45:00");
    expect(queueMinutes(2, 2700)).toBe(90);
    expect(queueMinutes(1, 0)).toBe(20);
  });
});
