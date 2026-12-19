import { describe, expect, it } from "vitest";
import { plainText } from "./format";

describe("plainText", () => {
  it("drops the Markdown markers of a task result and keeps the text", () => {
    expect(plainText("**Москва, 21–27 декабря 2026 (пн–вс)**\n- готово")).toBe("Москва, 21–27 декабря 2026 (пн–вс)\n- готово");
    expect(plainText("`code` and __bold__ and _italic_ [site](https://example.com)")).toBe("code and bold and italic site");
    expect(plainText("snake_case and 2 * 3 stay")).toBe("snake_case and 2 * 3 stay");
  });
});
