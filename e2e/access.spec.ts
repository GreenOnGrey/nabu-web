import { expect, test, type Route } from "@playwright/test";

test("FTR.NAB.CMN-0007 ACC-10 group changes refresh the list and card; a failed PUT changes nothing", async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name !== "desktop", "one browser flow covers the shared query cache");
  await context.addCookies([{ name: "mock-auth", value: "1", url: baseURL! }]);
  const legal = { id: "g-legal", name: "Юристы", builtin: null };
  const ops = { id: "g-ops", name: "Операции", builtin: null };
  const user = { id: "u3", email: "grace@example.com", name: "Грейс Хоппер", isAdmin: false, status: "active", lastSeenAt: null, createdAt: "2026-10-02T09:00:00Z", channels: [], groups: [] as typeof legal[] };
  let access = { admin: false, groups: [] as typeof legal[], models: [], defaultModel: null, channels: [], catalogItems: [] };
  let failPut = false;
  let listReads = 0;
  let cardReads = 0;
  let channelReads = 0;
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, json: body });

  await page.route("**/admin/api/v1/groups", (route) => json(route, { items: [legal, ops].map((g, position) => ({
    ...g, description: null, position: position + 1, memberCount: 0, grants: { models: [], defaultModel: null, channels: [], catalogItems: [] }, allEnabled: false,
  })) }));
  await page.route("**/admin/api/v1/channels", (route) => {
    channelReads += 1;
    return json(route, { items: [] });
  });
  await page.route("**/admin/api/v1/users**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "PUT" && path === "/admin/api/v1/users/u3/groups") {
      if (failPut) return json(route, { error: { code: "invalid_group", message: "refused" } }, 422);
      access = { ...access, groups: [legal] };
      user.groups = access.groups;
      return json(route, access);
    }
    if (path === "/admin/api/v1/users/u3/access") return json(route, access);
    if (path === "/admin/api/v1/users/u3") {
      cardReads += 1;
      return json(route, { user, channels: [], groupAgents: [] });
    }
    listReads += 1;
    return json(route, { items: [user] });
  });

  await page.goto("/admin/users");
  await expect(page.locator(".loading")).toHaveCount(0);
  const row = page.locator("tr").filter({ hasText: "Грейс Хоппер" });
  await expect(row.locator("td").nth(1)).toHaveText("—");
  await row.getByRole("button", { name: /Грейс Хоппер/ }).click();
  const dialog = page.getByRole("dialog");
  const initialLists = listReads;
  const initialCards = cardReads;
  const initialChannels = channelReads;

  await dialog.getByLabel("Добавить в группу").selectOption("g-legal");
  await expect(dialog.locator(".chips").first()).toContainText("Юристы");
  await expect(row.locator(".users-groups")).toContainText("Юристы");
  await expect.poll(() => listReads).toBeGreaterThan(initialLists);
  await expect.poll(() => cardReads).toBeGreaterThan(initialCards);
  await expect.poll(() => channelReads).toBeGreaterThan(initialChannels);

  failPut = true;
  const listsBeforeError = listReads;
  await dialog.getByLabel("Добавить в группу").selectOption("g-ops");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(dialog.locator(".chips").first().locator(".chip")).not.toContainText("Операции");
  await expect(row.locator(".users-groups")).not.toContainText("Операции");
  expect(listReads).toBe(listsBeforeError);
});
