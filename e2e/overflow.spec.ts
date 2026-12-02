import { expect, test } from "@playwright/test";

// FTR.NAB.TSK-0001 design §3.1–3.2: the table of tasks does not widen the page,
// and the panel does not scroll sideways at 420 px.
test("the task list and the panel do not scroll sideways", async ({ page }, info) => {
  await page.goto("/tasks");
  await page.waitForSelector("table.tasks-t");
  await page.evaluate(() => {
    const n = document.querySelector("td.task-last .task-run-note");
    if (n) n.textContent = "Сегодня первое число — пора проверить табель в 1С. ".repeat(4);
  });
  const list = await page.evaluate(() => {
    const wrap = document.querySelector("table.tasks-t")?.parentElement;
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      table: wrap ? wrap.scrollWidth - wrap.clientWidth : -1,
    };
  });
  expect(list.page).toBeLessThanOrEqual(0);
  if (info.project.name === "desktop") expect(list.table).toBeLessThanOrEqual(0);

  await page.goto("/tasks?task=k3");
  await page.waitForSelector(".taskside");
  const panel = await page.evaluate(() => {
    const body = document.querySelector(".taskside-bd");
    return body ? body.scrollWidth - body.clientWidth : -1;
  });
  expect(panel).toBeLessThanOrEqual(0);
});
