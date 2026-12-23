import { expect, it } from "vitest";
import { memoryPluginGranted, panelQuery } from "./CommitmentsPanel";

// FTR.NAB.MEM-0002 qa: MEM-VW-02.
it("MEM-VW-02: the chat panel asks for what the user owes and never for the subordinates", () => {
  const query = new URLSearchParams(panelQuery());
  expect(query.get("state")).toBe("open");
  expect(query.get("direction")).toBe("mine");
});

it("does not request memory state without the memory plugin grant", () => {
  expect(memoryPluginGranted(undefined)).toBe(false);
  expect(memoryPluginGranted([{ id: "dashboards" }])).toBe(false);
  expect(memoryPluginGranted([{ id: "memory" }])).toBe(true);
});
