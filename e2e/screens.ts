import { expect, type Page } from "@playwright/test";

// The screens of the comparison (FTR.NAB.CMN-0005 qa §5): every route and the
// states that appear after a click. `only` limits a screen to one width.
export interface Screen {
  name: string;
  path: string;
  /** A visitor without a session: the sign-in screen. */
  visitor?: boolean;
  only?: "desktop" | "phone";
  /** The memory of communications is on (mock-comm). */
  comm?: boolean;
  /** A scenario of the report of the catalog: its goal window (TIL-01) or its administration log (ACT-16). */
  usage?: "goal" | "events";
  /** The type of the connection of the model of the collection (mock-collect-model); LiteLLM by default. */
  collectModel?: "deepseek";
  /** The muted groups of the collection (mock-muted-groups): "one" — a group is returned to the collection,
   * "none" — the source is connected and nothing is returned. */
  mutedGroups?: "one" | "none";
  /** What to do after the page has settled, before the shot. */
  act?: (page: Page) => Promise<void>;
}

const click = (name: string) => async (page: Page) => {
  await page.getByRole("button", { name, exact: true }).first().click();
};

const ADMIN = ["users", "channels", "group-agents", "agent-pods", "models", "groups", "catalog", "service-agents", "sandbox-images", "comm", "clients", "usage", "audit", "settings"];

export const SCREENS: Screen[] = [
  { name: "login", path: "/login", visitor: true },
  { name: "login-error", path: "/login?error=not_member", visitor: true },
  { name: "chat", path: "/" },
  { name: "chat-topic-empty", path: "/chat/t1" },
  { name: "chat-topic-mail", path: "/chat/t2" },
  { name: "chat-archived", path: "/chat/a1" },
  { name: "chat-agent-menu", path: "/", act: click("Агент") },
  { name: "chat-new-topic", path: "/", only: "desktop", act: click("Новая тема") },
  { name: "chat-conversations", path: "/", only: "phone", act: click("Разговоры") },
  // FTR.NAB.CHAT-0001 R34: the preview of a file the agent sent
  { name: "chat-file-markdown", path: "/", act: async (page) => {
    await page.getByRole("button", { name: "Открыть release-notes.md" }).click();
    await page.getByRole("dialog").getByRole("heading", { name: "Релиз 1.3" }).waitFor();
  } },
  { name: "chat-file-table", path: "/", act: async (page) => {
    await page.getByRole("button", { name: "Открыть metrics.csv" }).click();
    await page.getByRole("dialog").locator("table").waitFor();
  } },
  { name: "chat-steps-open", path: "/", act: async (page) => { await page.getByRole("button", { name: /ещё \d+ шаг/ }).click(); } },
  { name: "profile-menu", path: "/", act: click("Профиль") },
  { name: "sections", path: "/", only: "phone", act: click("Разделы") },
  // FTR.NAB.CMN-0005 design §4: in the administration the burger holds its sections
  { name: "admin-sections", path: "/admin/audit", only: "phone", act: click("Администрирование") },
  // FTR.NAB.CMN-0003 design §2: the first visit opens «Коммуникации»; the facts are a tab of their own
  { name: "memory", path: "/memory" },
  { name: "memory-facts", path: "/memory?tab=facts" },
  { name: "memory-add", path: "/memory?tab=facts", act: async (page) => { await page.getByRole("button", { name: "Добавить запись" }).click(); } },
  // FTR.NAB.CMN-0003 design §3.1: the digest of a week names a channel the user has lost
  { name: "memory-tasks", path: "/memory?tab=tasks", comm: true }, // FTR.NAB.CMN-0003 qa TASK-21
  // FTR.NAB.ADM-0001 design §3.2: the search of the muted groups stands in place; a long name is cut, not laid out
  { name: "memory-tasks-muted", path: "/memory?tab=tasks", comm: true, mutedGroups: "one", act: async (page) => {
    const search = page.getByRole("textbox", { name: "Название заглушённой группы" });
    if (!(await search.isVisible())) throw new Error("the search of the muted groups is not in place");
    await search.fill("Тест");
    await page.getByRole("button", { name: /Тестовый чатик/ }).waitFor();
    // a long name is cut inside the card, not laid out over the neighbours
    if (!(await page.locator(".tcard").first().evaluate((el) => el.scrollWidth <= el.clientWidth))) throw new Error("the muted groups overflow the card");
  } },
  // design §3.2: nothing is returned yet — the way to return a group is still seen
  { name: "memory-tasks-muted-empty", path: "/memory?tab=tasks", comm: true, mutedGroups: "none", act: async (page) => {
    const search = page.getByRole("textbox", { name: "Название заглушённой группы" });
    if (!(await search.isVisible())) throw new Error("the search of the muted groups waited for a click");
    const remove = await page.locator(".tcard").first().getByRole("button", { name: "Убрать", exact: true }).count();
    if (remove > 0) throw new Error("a returned group is in place");
  } },
  // FTR.NAB.MEM-0002 R5, design §3.2: the fourth segment of the direction and the row of a subordinate
  { name: "memory-commitments-subordinate", path: "/memory?tab=commitments", comm: true, act: async (page) => {
    await page.getByRole("button", { name: "Должны подчинённые", exact: true }).click();
    await page.getByText("Прислать смету клиенту").waitFor();
  } },
  // FTR.NAB.MEM-0002 R3, design §3.1: the block of the chosen subordinates in the card of the collection
  { name: "memory-tasks-subordinates", path: "/memory?tab=tasks", comm: true, mutedGroups: "none", act: async (page) => {
    if (!(await page.locator(".tcard").first().getByText("anna@example.com").count())) throw new Error("the chosen subordinate is not in the card");
  } },
  // FTR.NAB.MEM-0001 design §3.1: the table with the level of a record, its period and its volume
  { name: "memory-comm", path: "/memory?tab=comm", comm: true },
  // FTR.NAB.CMN-0003 design §3.3, decision 28: more people and topics than the row shows — the rest is «+N»
  { name: "memory-comm-many", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /Перенос выпуска 2.4/ }).waitFor();
    await page.locator(".tg.more").first().waitFor();
  } },
  // FTR.NAB.CMN-0003 design §3.4, decisions 3 and 29: the note in a window of the whole page, the arrows of the list
  { name: "memory-comm-note", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /Перенос выпуска 2.4/ }).click();
    await page.locator(".note-h").waitFor();
    await page.locator(".note-nav").waitFor();
  } },
  // FTR.NAB.MEM-0003 R4, R7: the note of a meeting with the native player and the proposals
  { name: "memory-comm-meeting", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /Согласование релиза 2.3/ }).click();
    await page.locator(".note-h").waitFor();
    await page.locator(".meeting-player audio").waitFor();
  } },
  // FTR.NAB.MEM-0003 R5, design §3.4: the cards of the proposals — who owes, the person, the due date, the moment
  { name: "memory-comm-meeting-proposals", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /Согласование релиза 2.3/ }).click();
    await page.locator(".meeting-props").scrollIntoViewIfNeeded();
  } },
  // FTR.NAB.MEM-0003 R5: the confirmed proposals stay in the note as saved
  { name: "memory-comm-meeting-saved", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /Согласование релиза 2.3/ }).click();
    await page.getByRole("button", { name: "Сохранить выбранные" }).click();
    // the confirmed proposal is not repeated as «сохранено»: it is a commitment of the note, with its person
    const note = page.getByRole("dialog");
    const row = note.locator(".cm-wrap").filter({ hasText: "Прислать смету до пятницы" });
    await row.locator(".cm-who").getByText("Анна Петрова").waitFor();
    if (await note.locator(".meeting-prop.saved").count()) throw new Error("a saved proposal is repeated");
    if (await note.getByText("Предложенные договорённости").count()) throw new Error("the proposals are still shown");
  } },
  // FTR.NAB.CMN-0003 design §3.4: the edit of a note adds a topic and a person who was at the meeting
  { name: "memory-comm-note-edit", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /Согласование релиза 2.3/ }).click();
    await page.getByRole("button", { name: "Изменить" }).click();
    const person = page.getByRole("combobox", { name: "Добавить человека" });
    await person.click();
    await page.keyboard.type("Анна", { delay: 20 });
    await page.locator("[role=option]").first().waitFor();
  } },
  // FTR.NAB.MEM-0003 R1, design §3.1: the form rejects a file that is not audio before the upload
  { name: "memory-comm-upload", path: "/memory?tab=comm", comm: true, act: async (page) => {
    await page.getByRole("button", { name: "Загрузить встречу" }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await page.getByText("Это не аудио").waitFor();
  } },
  // FTR.NAB.CMN-0003 R19: the graph of people and topics, at rest and with a pinned person
  { name: "memory-graph", path: "/memory?tab=comm&view=graph", comm: true },
  { name: "memory-graph-pinned", path: "/memory?tab=comm&view=graph", comm: true, act: async (page) => {
    await page.getByRole("button", { name: /^Анна Петрова/ }).click();
    await page.mouse.move(0, 0);
  } },
  // FTR.NAB.CMN-0003 qa UI-12: a commitment from the chat with the link to its conversation
  { name: "memory-commitments", path: "/memory?tab=commitments", comm: true },
  // FTR.NAB.MEM-0002 R3, R5: the chat panel shows what the chosen subordinates owe without a filter of its own
  { name: "chat-commitments-subordinates", path: "/", comm: true, only: "desktop", act: async (page) => {
    await page.getByText("Прислать смету клиенту").waitFor();
  } },
  { name: "memory-commitments-filter", path: "/memory?tab=commitments", comm: true, act: async (page) => {
    const field = page.getByRole("combobox", { name: "Человек или тема" });
    await field.click();
    await field.fill("Бюджет");
    await page.getByRole("option", { name: /Бюджет/ }).click();
    await field.fill("Анна");
    await page.getByRole("option", { name: /Анна Петрова/ }).click();
    const chips = await page.locator(".cm-filter .tg").count();
    if (chips !== 1) throw new Error(`the field keeps ${chips} filters beside the person`);
  } },
  { name: "tasks", path: "/tasks" },
  // FTR.NAB.TSK-0001 R1, R3: the task in the panel at the right, with its model and the runs
  { name: "tasks-panel", path: "/tasks?task=k3" },
  // FTR.NAB.TSK-0001 R3: the task changed in the conversation while the panel had unsaved edits
  { name: "tasks-panel-changed", path: "/tasks?task=k4", act: async (page) => {
    // the reload opens the second event stream: the first one closes so that the shot can settle
    await page.reload();
    await page.locator(".taskside-instruction").waitFor();
    await page.locator(".taskside-instruction").fill("Собери метрики и пришли коротко");
    await page.getByText("Задание изменилось").waitFor();
  } },
  { name: "space", path: "/space" },
  // FTR.NAB.CHAT-0001 R34: a file of the space opens in the preview
  { name: "space-preview", path: "/space", act: async (page) => {
    // ATT-21: the button stands before «Download»; a file without a preview has none
    const row = page.getByRole("row", { name: /notes\/план\.md/ });
    const buttons = await row.locator(".file-actions > *").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()));
    if (buttons[0] !== "Просмотреть notes/план.md" || buttons[1] !== "Скачать") throw new Error(`ATT-21: the actions are ${buttons.join(", ")}`);
    if (await page.getByRole("button", { name: "Просмотреть backup/archive.zip" }).count()) throw new Error("ATT-21: an archive has a preview");
    await page.getByRole("button", { name: "Просмотреть notes/план.md" }).click();
    await page.getByRole("dialog").getByRole("heading", { name: "План" }).waitFor();
  } },
  // FTR.NAB.CMN-0001 CAT-16: every connected card has one access footer
  { name: "connections", path: "/connections", act: async (page) => {
    const expected = [
      ["GitHub", /^Действует до /],
      ["Jira", /^Нужно переподключить$/],
      ["Confluence", /^Бессрочно$/],
      ["Slack", /^Истёк, обновится при использовании$/],
      ["Grafana", /^Общий доступ$/],
    ] as const;
    for (const [title, text] of expected) {
      const card = page.locator(".cardgrid .ccard").filter({ hasText: title });
      const status = card.locator(".conn-status");
      if (await status.count() !== 1) throw new Error(`${title} has ${await status.count()} access footers`);
      if (!text.test((await status.innerText()).trim())) throw new Error(`${title} shows the wrong access footer`);
    }
    const disconnected = page.locator(".cardgrid .ccard").filter({ hasText: "Сводка" });
    if (await disconnected.locator(".conn-status").count() !== 0) throw new Error("a disconnected card has an access footer");
    const boxes = await page.locator(".cardgrid .ccard").evaluateAll((cards) => cards.map((card) => {
      const box = card.getBoundingClientRect();
      return { top: Math.round(box.top), height: box.height };
    }));
    for (const top of new Set(boxes.map((box) => box.top))) {
      const heights = boxes.filter((box) => box.top === top).map((box) => box.height);
      if (Math.max(...heights) - Math.min(...heights) > 1) throw new Error("cards in one row have different heights");
    }
  } },

  // FTR.NAB.CMN-0011 design §3.2: the filter of contexts only
  { name: "connections-contexts", path: "/connections", act: click("Контексты") },
  // FTR.NAB.CMN-0011 design §3.3: the second context asks to replace the current one
  { name: "connections-replace", path: "/connections", act: async (page) => {
    const card = page.locator(".cardgrid .ccard").filter({ hasText: "Маркетинг" });
    await card.getByRole("button", { name: "Подключить" }).click();
    await page.getByRole("dialog").getByText("Заменить контекст?", { exact: true }).waitFor();
  } },

  { name: "admin", path: "/admin" },
  ...ADMIN.map((s) => ({ name: `admin-${s}`, path: `/admin/${s}` })),
  // FTR.NAB.CMN-0001 design §3.10: a row of the audit opens its arguments and the
  // full error with the copy button
  { name: "admin-audit-open", path: "/admin/audit", act: async (page) => { await page.locator("tbody tr").first().click(); } },
  // FTR.NAB.CMN-0003 qa UI-13: the explicit thinking off of the model of the collection, under the block «Сбор»
  // FTR.NAB.MEM-0001 design §3.7: the usage of the memory of communications is a tab of its own
  { name: "admin-comm-stats", path: "/admin/comm?tab=stats", comm: true },
  // FTR.NAB.MEM-0003 R8, design §3.6: the fourth chart «Compacted voice recordings» under the levels
  { name: "admin-comm-stats-meetings", path: "/admin/comm?tab=stats", comm: true, act: async (page) => {
    if ((await page.locator(".nb-use-card").count()) !== 4) throw new Error("the fourth block of the usage is not in place");
    if ((await page.locator(".nb-use-users").getByRole("columnheader", { name: "Встречи" }).count()) !== 1) throw new Error("the column of meetings is not in the table");
    if ((await page.locator(".nb-use-users").getByRole("columnheader", { name: "Минуты" }).count()) !== 1) throw new Error("the column of minutes is not in the table");
    await page.locator(".lab", { hasText: "Сжатые записи голосовых сообщений" }).scrollIntoViewIfNeeded();
  } },
  { name: "admin-comm-thinking", path: "/admin/comm", act: async (page) => { await page.getByText("Отключать размышление явно").scrollIntoViewIfNeeded(); } },
  // UI-13: a DeepSeek model of the collection gets the hint instead of the switch
  { name: "admin-comm-thinking-deepseek", path: "/admin/comm", collectModel: "deepseek",
    act: async (page) => { await page.getByText("Размышление этой модели при сборе отключается всегда.").scrollIntoViewIfNeeded(); } },
  // FTR.NAB.CHAT-0001 design §3.4: a new connection — the models the provider lists and their prices
  { name: "admin-models-add", path: "/admin/models", act: async (page) => {
    await page.getByRole("button", { name: "Добавить подключение" }).click();
    await page.getByRole("button", { name: "OpenAI-совместимый" }).click();
    await page.getByLabel("Ключ", { exact: true }).fill("sk-live-0123456789");
    await page.getByLabel("Базовый URL").fill("https://litellm.apps.citydrive.ru/v1");
    await page.getByRole("button", { name: "Загрузить модели" }).click();
    await page.getByRole("dialog").getByRole("checkbox", { name: "GLM-5.3" }).waitFor();
  } },
  // FTR.NAB.CHAT-0001 design §3.4: the codemode switch of a model and its chip
  { name: "admin-models-codemode", path: "/admin/models", act: async (page) => {
    await page.getByRole("button", { name: "Изменить модели" }).first().click();
    await page.getByRole("button", { name: "Возможности GLM-5.3", exact: true }).click();
    await page.getByText("Codemode", { exact: true }).waitFor();
    if (!(await page.getByText("codemode", { exact: true }).first().isVisible())) throw new Error("the codemode chip is not in the list");
  } },
  // FTR.NAB.CMN-0008 design §3: the card of a package, the profiles
  { name: "admin-sandbox-package", path: "/admin/sandbox-images", only: "desktop", act: async (page) => { await page.getByText("opencv-python").first().click(); } },
  { name: "admin-sandbox-profiles", path: "/admin/sandbox-images", act: async (page) => { await page.getByRole("tab", { name: "Профили" }).click(); } },
  // FTR.HMR.CMN-0007 design §3: the proxies, a proxy of package registries open
  { name: "admin-sandbox-proxies", path: "/admin/sandbox-images", act: async (page) => { await page.getByRole("tab", { name: "Прокси" }).click(); } },
  { name: "admin-sandbox-proxy-edit", path: "/admin/sandbox-images", only: "desktop", act: async (page) => {
    await page.getByRole("tab", { name: "Прокси" }).click();
    await page.getByRole("button", { name: "Изменить" }).first().click();
    await page.getByRole("dialog").waitFor();
  } },
  { name: "admin-clients-edit", path: "/admin/clients", act: click("Изменить") },
  { name: "admin-clients-delete", path: "/admin/clients", act: click("Удалить") },
  // FTR.NAB.CMN-0006 design §3: the tools of a checked item with its file argument open, and a new item before a check
  { name: "admin-catalog-tools", path: "/admin/catalog", act: async (page) => {
    await click("Изменить")(page);
    await page.getByRole("button", { name: /^Аргументы/ }).first().click();
  } },
  { name: "admin-catalog-new", path: "/admin/catalog", act: click("Добавить MCP") },
  // FTR.NAB.CHAT-0005 design §3.1: the tab «Usage» of the catalog
  { name: "admin-catalog-usage", path: "/admin/catalog", act: click("Использование") },
  // FTR.NAB.CHAT-0005 qa ACT-06 (R27, R23): after a withdrawal the item is hidden by default and
  // comes back under «включая снятые» with the date of the withdrawal and without hints
  { name: "admin-catalog-usage-ACT-06", path: "/admin/catalog", act: async (page) => {
    await click("Использование")(page);
    await expect(page.getByRole("row", { name: /github/ })).toBeVisible();
    await expect(page.getByText("yandex-mail", { exact: true })).toHaveCount(0);
    await page.getByLabel("Включая снятые").check();
    const row = page.getByRole("row", { name: /yandex-mail/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText("снята");
    await expect(row.locator(".nb-cu-chip")).toHaveCount(0);
  } },
  // FTR.NAB.CHAT-0005 qa ACT-16 (R31): the administration log carries the three catalog actions
  // after a withdrawal, a publication and a grant revocation, each with its reason and author
  { name: "admin-audit-ACT-16", path: "/admin/audit", usage: "events", act: async (page) => {
    const log = page.locator(".nb-adm-log");
    await expect(log).toBeVisible();
    await expect(log).toContainText("catalog.unpublish");
    await expect(log).toContainText("catalog.publish");
    await expect(log).toContainText("catalog.grant.revoke");
    await expect(log).toContainText("переходим на Jira");
    await expect(log).toContainText("evgeny@example.com");
  } },
  // FTR.NAB.CHAT-0005 qa SEC-01 (R26): a filter by a group of two people shows numbers only — no names or lists
  { name: "admin-catalog-usage-SEC-01", path: "/admin/catalog", act: async (page) => {
    await click("Использование")(page);
    await expect(page.getByRole("row", { name: /github/ })).toBeVisible();
    await page.getByLabel("Группа").selectOption({ label: "Продажи" });
    // the filter reaches the answer: «docling» is granted to «Все пользователи» only
    await expect(page.getByText("docling", { exact: true })).toHaveCount(0);
    const report = page.locator(".nb-cu");
    await expect(report).not.toContainText("Ада Лавлейс");
    await expect(report).not.toContainText("Алан Тьюринг");
    await expect(report).not.toContainText("@example.com");
    await expect(page.getByRole("row", { name: /github/ })).toContainText("310");
  } },
  // FTR.NAB.CHAT-0005 qa TIL-01 (R16): ninety days of data — the goal tile shows its value,
  // the tools and the success share carry their trends, the tops are filled
  { name: "admin-catalog-usage-TIL-01", path: "/admin/catalog", usage: "goal", act: async (page) => {
    await click("Использование")(page);
    const tiles = page.locator(".nb-cu-tiles");
    await expect(tiles).toContainText("доля мёртвых");
    await expect(tiles).toContainText("инструментов в опубликованных позициях");
    await expect(tiles).toContainText("доля успешных вызовов");
    await expect(tiles).toContainText("топ вызовов");
    await expect(tiles).toContainText("топ ошибок");
    const dead = tiles.locator(".nb-cu-tile").filter({ hasText: "доля мёртвых" });
    await expect(dead.locator(".v")).toContainText("15");
    await expect(dead).toContainText("6 из 40");
    await expect(tiles).toContainText("тренд от 2 точек");
  } },
  // FTR.NAB.CMN-0011 design §3.5: the form of a context
  { name: "admin-catalog-context", path: "/admin/catalog", act: click("Добавить контекст") },
  // FTR.NAB.CMN-0011 design §3.6: the opened context — synchronization, size, skills, connections
  { name: "admin-catalog-context-edit", path: "/admin/catalog", act: async (page) => {
    await page.getByRole("row", { name: /Аналитика CityDrive/ }).getByRole("button", { name: "Изменить" }).click();
    await page.getByRole("dialog").getByText("Синхронизация", { exact: true }).waitFor();
  } },
  // FTR.NAB.CMN-0001 design §11: the deletion of an item of the catalog waits for the confirmation by name
  { name: "admin-catalog-delete", path: "/admin/catalog", act: async (page) => {
    await page.getByRole("button", { name: "Изменить" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await page.getByRole("dialog").getByText("покинет каталог", { exact: false }).waitFor();
  } },
  // FTR.NAB.ADM-0001 design §3.1: OAuth MCP of an item, registered
  { name: "admin-catalog-mcp-oauth", path: "/admin/catalog", act: async (page) => {
    await page.getByRole("button", { name: "Изменить" }).nth(1).click();
    await page.getByRole("dialog").getByText("nabu-7f3c2a", { exact: false }).waitFor();
    // FTR.NAB.ADM-0001 CAT-NODEV-03: no switch «in development»
    if (await page.getByRole("dialog").getByText("в разработке").count()) throw new Error("CAT-NODEV-03: the switch is shown");
  } },
  // FTR.NAB.CMN-0007 design §3.2: the card of an ordinary group
  { name: "admin-groups-card", path: "/admin/groups", act: async (page) => { await page.getByText("Продажи", { exact: true }).click(); } },
  // FTR.NAB.CMN-0002 design §3.3, FTR.NAB.CMN-0001 design §3.7: the card of a user and the block that asks first
  // FTR.NAB.CMN-0002 qa UI-06: the card and the confirmation of a block
  { name: "admin-users-card", path: "/admin/users", act: async (page) => { await page.getByRole("button", { name: "Алан Тьюринг" }).click(); } },
  { name: "admin-users-block", path: "/admin/users", act: click("Заблокировать") },
  // FTR.NAB.CMN-0005 qa CMP-01: the dialog keeps the focus in the field being typed in — the form beside it renders
  // on every letter and makes a new onClose with it (ui-kit 1.19.0)
  { name: "admin-groups-create", path: "/admin/groups", act: async (page) => {
    await page.getByRole("button", { name: "Создать группу" }).click();
    const note = page.getByRole("dialog").getByLabel("Описание");
    await note.click();
    await page.keyboard.type("Отдел продаж");
    if (!(await note.evaluate((el) => el === document.activeElement))) throw new Error("CMP-01: the focus left the field being typed in");
    if ((await note.inputValue()) !== "Отдел продаж") throw new Error("CMP-01: the text did not reach the field");
  } },
];
