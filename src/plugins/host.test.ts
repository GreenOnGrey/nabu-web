import { describe, expect, it } from "vitest";
import { compatibleUIKit, pluginRemoteName } from "./host";

describe("plugin UI host", () => {
  it("builds a safe remote name", () => {
    expect(pluginRemoteName("memory")).toBe("nabu_plugin_memory");
    expect(pluginRemoteName("my-plugin")).toBe("nabu_plugin_my_plugin");
    expect(pluginRemoteName("a.b")).toBe("nabu_plugin_a_b");
  });
  it("lets a plugin lag behind the host within one major", () => {
    expect(compatibleUIKit("1.30.1", "1.30.1")).toBe(true);
    expect(compatibleUIKit("1.30.2", "1.30.1")).toBe(true);
    expect(compatibleUIKit("1.30.0", "1.38.0")).toBe(true);
    expect(compatibleUIKit("1.38.0", "1.40.2")).toBe(true);
    expect(compatibleUIKit("1.31.0", "1.30.1")).toBe(false);
    expect(compatibleUIKit("1.39.0", "1.38.0")).toBe(false);
    expect(compatibleUIKit("2.0.0", "1.30.1")).toBe(false);
    expect(compatibleUIKit("1.30.0", "2.0.0")).toBe(false);
    expect(compatibleUIKit("bad", "1.30.1")).toBe(false);
    expect(compatibleUIKit(undefined, "1.30.1")).toBe(true);
  });
});
