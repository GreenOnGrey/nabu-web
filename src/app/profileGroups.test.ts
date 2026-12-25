import { describe, expect, it } from "vitest";
import type { UserGroupRef } from "../api/types";
import { profileGroupTags } from "./ProfileMenu";

// FTR.NAB.CMN-0012 qa TAG-02, TAG-03: profile group tags, read-only.
describe("profile group tags", () => {
  const group = (id: string, name: string, builtin: UserGroupRef["builtin"] = null): UserGroupRef => ({ id, name, builtin });

  it("TAG-02: puts Administrators first and hides the built-in All users group", () => {
    const tags = profileGroupTags([group("all", "All users", "all"), group("a", "Analytics"), group("b", "Product")], true, "Administrators");
    expect(tags).toEqual(["Administrators", "Analytics", "Product"]);
  });

  it("TAG-03: an ordinary user without groups has no tags, so the menu shows a dash", () => {
    expect(profileGroupTags([group("all", "All users", "all")], false, "Administrators")).toEqual([]);
  });
});
