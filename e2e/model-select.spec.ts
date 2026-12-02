import { expect, test } from "@playwright/test";

// FTR.NAB.TSK-0001 R1: the select of a model opens wholly inside the window,
// also in a short panel where the field sits at the bottom (no runs yet).
for (const id of ["k1", "k4"]) {
  test(`the model list opens inside the window for ${id}`, async ({ page }) => {
    await page.goto(`/tasks?task=${id}`);
    await page.waitForSelector(".taskside");
    const field = page.locator(".taskside .field").filter({ hasText: "Модель" });
    await field.locator(".select-btn").click();
    const list = page.locator(".select-list");
    await expect(list).toBeVisible();
    const box = await list.boundingBox();
    const height = await page.evaluate(() => window.innerHeight);
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(100);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height);
  });
}
