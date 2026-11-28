import { describe, expect, it } from "vitest";
import type { Subordinate } from "../../api/types";
import { SUBORDINATE_LIMIT, addSubordinate, cleanSubordinates, subordinateLabel } from "./subordinates";

const person = (id: string, email: string, name = ""): Subordinate => ({ id, email, name });

// FTR.NAB.MEM-0002 R3: the block of the collection settings offers only people with an email and stops at 20.
describe("FTR.NAB.MEM-0002 R3: the subordinates of the collection", () => {
  it("drops a person without an email and a duplicate before the settings are saved", () => {
    const list = cleanSubordinates([person("p1", "anna@example.com", "Анна"), person("p2", ""), person("p1", "anna@example.com"), person("p3", "ivan@example.com")]);
    expect(list.map((p) => p.id)).toEqual(["p1", "p3"]);
  });

  it("never offers a person without an email", () => {
    const before = [person("p1", "anna@example.com")];
    expect(addSubordinate(before, person("p2", ""))).toBe(before);
  });

  it("stops at twenty and keeps the chosen list as it is on a second choice of the same person", () => {
    const many = Array.from({ length: SUBORDINATE_LIMIT }, (_, i) => person(`p${i}`, `p${i}@example.com`));
    expect(addSubordinate(many, person("new", "new@example.com"))).toBe(many);
    expect(addSubordinate(many.slice(0, 2), person("p1", "anna@example.com"))).toHaveLength(2);
    expect(cleanSubordinates([...many, person("new", "new@example.com")])).toHaveLength(SUBORDINATE_LIMIT);
  });

  it("labels a person by a name or else an address", () => {
    expect(subordinateLabel(person("p1", "anna@example.com", "Анна Петрова"))).toBe("Анна Петрова");
    expect(subordinateLabel(person("p2", "ivan@example.com"))).toBe("ivan@example.com");
  });
});
