import { expect, it } from "vitest";
import { panelQuery } from "./CommitmentsPanel";

// FTR.NAB.MEM-0002 qa: MEM-VW-02.
it("MEM-VW-02: the chat panel asks for what the user owes and never for the subordinates", () => {
  const query = new URLSearchParams(panelQuery());
  expect(query.get("state")).toBe("open");
  expect(query.get("direction")).toBe("mine");
});
