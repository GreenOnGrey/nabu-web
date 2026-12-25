// A mock of the Nabu API with fixed data that serves one build of nabu-web — the
// server of the screen comparison (FTR.NAB.CMN-0005 qa §5, NAB-01):
//   DIST=<dist of a build> PORT=<n> node e2e/mock.mjs
// The state of a request comes with its cookies, so screens are shot in parallel:
//   mock-theme=light|dark   the theme of the profile
//   mock-auth=0             a visitor: /api/v1/me answers 401 and the app shows sign-in
//   mock-comm=1             the memory of communications is on: the chat commitments panel shows the open commitments
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const DIST = path.resolve(process.env.DIST ?? "dist");
const PORT = Number(process.env.PORT ?? 5300);
const T = (hm, day = "11") => `2026-10-${day}T${hm}:00Z`;

const me = (theme = "light") => ({ id: "u1", email: "ada@example.com", name: "Ада Лавлейс", isAdmin: true, language: "ru", theme, timezone: "Europe/Moscow",
  channels: [{ kind: "telegram", available: true, reason: "all_users", binding: { account: "@ada", boundAt: T("09:00", "01") } }, { kind: "email", available: true, reason: "always", address: "ada@nabu.example" }],
  // FTR.NAB.CMN-0012 R6: groups of the user in the profile
  groups: [{ id: "g1", name: "Аналитика", builtin: null }, { id: "g2", name: "Продукт", builtin: null }] });
const config = { authProvider: "github", providerLabel: "GitHub", allowedOrg: "GreenOnGrey", languages: ["en", "ru", "de", "es", "zh"], defaultLanguage: "en",
  uploadMaxBytes: 20000000, voice: true, spaces: true, turnStaleSeconds: 1860, channels: { telegram: true, email: true }, version: "1.0.0",
  // FTR.NAB.CHAT-0007 R3: the stand of the screens dictates, in the languages of GigaAM
  voiceStream: { enabled: true, languages: ["ru", "en"] } };

// FTR.NAB.CMN-0001 R28 (design §3.10): the audit, with a row whose details are long
// enough to be cut in the table and opened by a click
const auditRows = [
  { id: 12, at: T("10:42"), agentKind: "personal", agent: "Ассистент", userEmail: "ada@example.com", clientName: null, initiatorEmail: null,
    channel: "web", server: "hammurapi", tool: "read_document",
    argsSummary: JSON.stringify({ path: "reports/q1.pdf", pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ocr: false }),
    result: "error",
    error: "MCP error -32603: the document service is unavailable: the connection was refused by the upstream at 10.0.0.14:8443 after 30 s" },
  { id: 11, at: T("10:31"), agentKind: "personal", agent: "Ассистент", userEmail: "ada@example.com", clientName: "Portfolio", initiatorEmail: "ada@example.com",
    channel: "client:portfolio", server: "nabu", tool: "chat_attach",
    argsSummary: JSON.stringify({ path: "reports/summary.md" }), result: "ok", error: null },
  { id: 10, at: T("09:58"), agentKind: "service", agent: "memory-collector", userEmail: null, clientName: null, initiatorEmail: "ada@example.com",
    channel: "email", server: null, tool: "model", argsSummary: JSON.stringify({ errorClass: "rate_limit" }),
    result: "error", error: "429 Too Many Requests: the provider slowed the request down" },
];

// FTR.NAB.CMN-0008: requests of libraries and the profiles of sandbox images
const pkg = (ecosystem, name, users, agent, auto, kinds, extra = {}) => ({ ecosystem, name, aliases: [], users, signals: agent + auto, bySource: { agent, auto },
  byProfile: { documents: agent + auto }, byKind: kinds, previousSignals: Math.round((agent + auto) * 0.7), new: false, lastAt: T("10:00"), status: "new", ...extra });
const sandboxPackages = [
  pkg("pypi", "opencv-python", 14, 9, 23, { personal: 22, group: 7, service: 3 }, { aliases: [{ ecosystem: "python-module", name: "cv2", builtin: true }] }),
  pkg("apt", "ffmpeg", 9, 4, 17, { personal: 18, group: 3 }, { status: "planned", aliases: [{ ecosystem: "command", name: "ffmpeg", builtin: false }] }),
  pkg("pypi", "pymupdf", 6, 2, 8, { personal: 10 }, { status: "added", profile: "documents", version: "v0.4.0", previousSignals: 10 }),
  pkg("python-module", "qrcode", 4, 0, 5, { personal: 4, service: 1 }, { new: true, previousSignals: 0 }),
  pkg("pypi", "tensorflow", 3, 3, 2, { personal: 5 }, { status: "rejected", note: "Слишком тяжёлый", previousSignals: 7 }),
  pkg("pypi", "reqeusts", 1, 1, 0, { personal: 1 }, { new: true, previousSignals: 0, lookalike: "requests" }),
];
// FTR.HMR.CMN-0007 R16, R21: the proxies of sandboxes
const sandboxProxies = [
  { name: "packages", kind: "packages", title: "Реестры пакетов", description: "npm, Go-модули и PyPI для сборки и тестов проекта.",
    ecosystems: ["go", "npm", "pypi"], registries: [{ ecosystem: "npm", url: "https://npm.company.local", internal: true, tokenSet: true }],
    allow: [{ host: "proxy.golang.org", port: 443, internal: false }, { host: "registry.npmjs.org", port: 443, internal: false },
      { host: "pypi.org", port: 443, internal: false }, { host: "files.pythonhosted.org", port: 443, internal: false }, { host: "npm.company.local", port: 443, internal: true }],
    env: [{ name: "GOPROXY", value: "https://proxy.golang.org", secret: false }, { name: "GOFLAGS", value: "-mod=mod", secret: false },
      { name: "PIP_INDEX_URL", value: "https://pypi.org/simple", secret: false }, { name: "NPM_TOKEN", secret: true, set: true }],
    state: "ok", checkedAt: T("10:00"), assigned: { personal: false, group: false, services: ["hammurapi-codegen", "hammurapi-review-update"] } },
  { name: "corp-docs", kind: "hosts", title: "Вики компании", description: "Внутренняя вики: регламенты и шаблоны документов.",
    allow: [{ host: "wiki.company.local", port: 443, internal: true }, { host: "*.docs.company.local", port: 443, internal: true }],
    env: [{ name: "WIKI_TOKEN", secret: true, set: true }],
    state: "unreachable", checkError: "dial tcp 10.0.4.12:443: i/o timeout", checkedAt: T("10:00"), assigned: { personal: true, group: false, services: [] } },
];
const proxyTemplates = { packages: {
  go: { hosts: ["proxy.golang.org", "sum.golang.org"], env: ["GOPROXY=https://proxy.golang.org", "GOFLAGS=-mod=mod"] },
  npm: { hosts: ["registry.npmjs.org"], env: [] },
  pypi: { hosts: ["pypi.org", "files.pythonhosted.org"], env: ["PIP_INDEX_URL=https://pypi.org/simple"] } } };
const prof = (name, kind, extra) => ({ name, kind, description: "", state: "ready", nodesReady: 1, nodesTotal: 1,
  assignedTo: { personal: false, group: false, services: [] }, baseVersion: "v0.5.0", ...extra });
const sandboxProfiles = { customImages: true, prefixes: ["registry.company.local/nabu/"], currentVersion: "v0.5.0",
  assignments: { personal: "company-tools", group: "documents", proxies: { personal: ["corp-docs"], group: [] },
    defaults: { personal: "documents", group: "documents", service: "base" } },
  profiles: [
    prof("base", "builtin", { imageRef: "ghcr.io/greenongrey/nabu-sandbox-base:v0.5.0", assignedTo: { personal: false, group: false, services: ["memory-collector"] },
      inventory: { name: "base", kind: "builtin", tools: [{ group: "archives", name: "zip", version: "3.0" }, { group: "python", name: "python3", version: "3.13.5" }] } }),
    prof("documents", "builtin", { imageRef: "ghcr.io/greenongrey/nabu-sandbox-documents:v0.5.0", assignedTo: { personal: false, group: true, services: ["report-builder"] },
      inventory: { name: "documents", kind: "builtin", includes: "base", tools: [{ group: "PDF", name: "typst", version: "0.15.1" }], python: [{ name: "pandas", version: "3.1.0" }] } }),
    prof("company-tools", "custom", { imageRef: "registry.company.local/nabu/company-tools:2025.10", imageDigest: "sha256:3f9a1d2c4b5e6f70819a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5ec21e",
      baseVersion: "v0.4.0", nodesReady: 2, nodesTotal: 3, description: "Есть Oracle Instant Client и sqlplus.", assignedTo: { personal: true, group: false, services: [] },
      inventory: { name: "company-tools", kind: "custom", commands: ["sqlplus", "corp-tickets"], python: [{ name: "oracledb", version: "3.3.0" }] } }),
    prof("oracle-client", "custom", { imageRef: "registry.company.local/nabu/oracle-client:1.2", state: "error", error: "sandbox_probe_no_bash", nodesReady: 0, nodesTotal: 0 }),
  ] };

const model = { connectionId: "c1", model: "sonnet", name: "sonnet-5", connection: "Anthropic", caps: { image: true, tools: true, reasoning: true, contextWindow: 200000 },
  price: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 } };
const flash = { connectionId: "c2", model: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", connection: "DeepSeek", caps: { image: true, tools: true, reasoning: false, contextWindow: 128000 },
  price: { input: 0.14, output: 0.28, cacheRead: 0.014, cacheWrite: 0 } };
// FTR.NAB.CHAT-0001 R16: many models — the list scrolls and the menu keeps its place on the screen
// FTR.NAB.CHAT-0001 R16: a model whose price Nabu does not know (GigaChat is billed by packages) has no price
const extra = [["giga", "GigaChat 2 Max", "GigaChat", 131072, false], ["giga", "GigaChat 2 Lite", "GigaChat", 131072, false],
  ["zai", "GLM-4.6", "Z.AI", 200000, true, { input: 0.6, output: 2.2, cacheRead: 0.11, cacheWrite: 0 }],
  ["zai", "GLM-4.5-Air", "Z.AI", 128000, false, { input: 0.2, output: 1.1, cacheRead: 0.02, cacheWrite: 0 }],
  ["ds", "DeepSeek V4.1 Pro", "DeepSeek", 1000000, false, { input: 1.74, output: 3.48, cacheRead: 0.145, cacheWrite: 0 }],
  ["oa", "gpt-5.1", "OpenAI", 400000, false, { input: 1.25, output: 10, cacheRead: 0.125, cacheWrite: 0 }],
  ["oa", "gpt-5.1-mini", "OpenAI", 400000, false, { input: 0.25, output: 2, cacheRead: 0.025, cacheWrite: 0 }],
  ["oa", "o4-mini", "OpenAI", 200000, false, { input: 1.1, output: 4.4, cacheRead: 0.275, cacheWrite: 0 }],
  ["oa", "gemini-3-pro", "Google", 1000000, false, { input: 2, output: 12, cacheRead: 0.2, cacheWrite: 0 }]]
  .map(([c, name, connection, window, image, price]) => ({
    connectionId: c, model: name, name, connection, caps: { image, tools: true, reasoning: false, contextWindow: window },
    ...(price ? { price } : {}) }));
const agent = { name: "Набу", tone: "business", model, defaultModel: model, chosen: false, availableModels: [model, flash, ...extra], context: { tokens: 42000, window: 200000 } };
const conv = (id, kind, title, extra = {}) => ({ id, kind, title, lastMessageAt: T("14:12"), archivedAt: null, createdAt: T("09:00", "01"), source: "chat", unreadCount: 0, writesRequireConfirmation: false, ...extra });
const conversations = [conv("main", "main", null), conv("t1", "topic", "Релиз 1.4", { lastMessageAt: T("10:00") }),
  conv("t2", "topic", "Счёт от поставщика", { source: "email", unreadCount: 2, writesRequireConfirmation: true, lastMessageAt: T("08:30") })];
const archived = [conv("a1", "topic", "Переезд на поды", { archivedAt: T("12:00", "03"), lastMessageAt: T("12:00", "03") })];
const msg = (id, role, text, extra = {}) => ({ id, conversationId: "main", role, text, channel: "web", status: "done", attachments: [], toolSteps: [], model: "sonnet", errorClass: null, errorText: null, replyTo: null, createdAt: T("14:00"), ...extra });
const step = (id, tool, summary, status = "done", server = "nabu") => ({ id, server, tool, summary, status });
const messages = {
  main: [
    msg("m1", "user", "Какие требования ещё не покрыты тестами?", { createdAt: T("14:01") }),
    msg("m2", "assistant", "Без тестов остаются три требования:\n\n- **R17** — перечень изменений\n- **R23** — запрет переопределений\n- **R26** — отставание версии\n\n| Требование | Тест |\n|---|---|\n| R17 | `HMR-01` |\n| R23 | `CHK-01` |\n\n```\nnpm run lint\n```", {
      createdAt: T("14:02"), toolSteps: [step("s1", "memory_search", "memory_search — найдено 3 записи"), step("s2", "read", "read — spec.md", "done", "workspace")] }),
    // FTR.NAB.CHAT-0001 R33, R34: files the agent sent — a thumbnail, tiles of the preview, a download tile
    msg("m2f", "assistant", "Отчёт, таблица и график — во вложениях.", { createdAt: T("14:03"), attachments: [
      { id: "fa1", fileName: "chart.png", mimeType: "image/png", size: 68 },
      { id: "fa2", fileName: "release-notes.md", mimeType: "text/markdown", size: 120 },
      { id: "fa3", fileName: "metrics.csv", mimeType: "text/csv", size: 90 },
      { id: "fa4", fileName: "data.zip", mimeType: "application/zip", size: 1204000 },
    ] }),
    msg("m3", "user", "Напомни завтра в 10 про ревью", { createdAt: T("14:10"), channel: "telegram", attachments: [{ id: "f1", fileName: "план.pdf", mimeType: "application/pdf", size: 1200 }] }),
    msg("m4", "assistant", "Готово: напомню завтра в 10:00.", { createdAt: T("14:10"), channel: "telegram",
      toolSteps: [1, 2, 3, 4, 5].map((n) => step(`t${n}`, "tasks_create", `tasks_create — шаг ${n}`, n === 4 ? "error" : "done")) }),
    msg("m5", "user", "Собери перечень изменений", { createdAt: T("14:12") }),
    msg("m6", "assistant", "", { createdAt: T("14:12"), status: "failed", errorClass: "rate_limit" }),
  ],
  t1: [],
  t2: [
    msg("e1", "user", "Добрый день! Высылаю счёт за октябрь.", { conversationId: "t2", channel: "email", createdAt: T("08:30"),
      context: { email: { from: "sales@example.com", fromName: "Поставщик", to: ["ada@nabu.example"], cc: ["boss@example.com"], subject: "Счёт №42", mode: "direct", quoted: "> Прошу выслать счёт.", tooLarge: null } } }),
    msg("e2", "assistant", "Счёт получен. Подготовил ответ — нужно подтверждение отправки.", { conversationId: "t2", channel: "email", createdAt: T("08:31") }),
    msg("e3", "user", "", { conversationId: "t2", createdAt: T("08:32"), context: { confirmation: { id: "c0", status: "approved", summary: "сохранить счёт в пространство" } } }),
  ],
  a1: [msg("o1", "user", "Когда переезд?", { conversationId: "a1", createdAt: T("11:00", "03") }), msg("o2", "assistant", "Переезд завершён 3 октября.", { conversationId: "a1", createdAt: T("11:01", "03") })],
};
const confirmations = [{ id: "c1", conversationId: "t2", server: "mail", tool: "send", summary: "отправить письмо поставщику", argsPreview: '{ "to": "sales@example.com", "subject": "Re: Счёт №42" }', status: "pending", createdAt: T("08:33"), expiresAt: T("09:33") }];
let k4Reads = 0;
const taskModel = { connectionId: "giga", model: "GigaChat 2 Max", name: "GigaChat 2 Max", connection: "GigaChat", available: true };
const tasks = [
  // FTR.NAB.TSK-0001 R1, R3: a task with a model of its own, opened in the panel
  { id: "k3", title: "Сводка метрик", instruction: "Собери метрики за неделю, сравни с прошлой неделей, выдели три главных изменения и пришли графики и вывод. Если данных за какой-то день нет — скажи об этом, а не пропускай.",
    schedule: { kind: "cron", cron: "0 10 * * 1", timezone: "Europe/Moscow", human: "Каждый понедельник в 10:00" }, channel: "telegram", status: "active", nextRunAt: T("06:00", "12"), failures: 0, pauseReason: null,
    lastRun: { at: T("06:00", "12"), status: "ok", summary: "Сводка за 24.11–30.11 отправлена" }, createdAt: T("09:00", "01"), kind: "agent", pauseKind: null, model: taskModel },
  // FTR.NAB.TSK-0001 R3: the same task, changed in the conversation while the panel is open (e2e/tasks-panel-changed)
  { id: "k4", title: "Сводка метрик", instruction: "Собери метрики за неделю, сравни с прошлой неделей, выдели три главных изменения и пришли графики и вывод.",
    schedule: { kind: "cron", cron: "0 10 * * 1", timezone: "Europe/Moscow", human: "Каждый понедельник в 10:00" }, channel: "telegram", status: "active", nextRunAt: T("06:00", "12"), failures: 0, pauseReason: null,
    lastRun: null, createdAt: T("09:00", "01"), kind: "agent", pauseKind: null, model: taskModel },
  { id: "k1", title: "Утренняя сводка", instruction: "Собери почту и календарь", schedule: { kind: "cron", cron: "0 9 * * *", timezone: "Europe/Moscow", human: "Каждый день в 09:00" }, channel: "telegram", status: "active", nextRunAt: T("06:00", "12"), failures: 0, pauseReason: null,
  lastRun: { at: T("06:00"), status: "ok", summary: "Сводка отправлена" }, createdAt: T("09:00", "01"), kind: "agent", pauseKind: null, model: null },
];
const space = { state: "running", usedBytes: 1200000, quotaBytes: 100000000, files: 2, lastActivityAt: T("13:00"), enabled: true };
const files = [{ path: "notes/план.md", size: 2048, sha256: "ab12", modifiedAt: T("13:00"), modifiedBy: "agent" }, { path: "счёт.pdf", size: 120000, sha256: "cd34", modifiedAt: T("08:40"), modifiedBy: "user" },
  { path: "backup/archive.zip", size: 1204000, sha256: "ef56", modifiedAt: T("08:00"), modifiedBy: "agent" }];
const catalog = [
  { id: "i1", type: "mcp", name: "github", title: "GitHub", description: "Задачи и запросы на изменение.", mode: "personal", authKind: "oauth", readOnly: false, status: "available", connected: true, connectedAt: T("09:00", "02"), expiresAt: T("09:00", "18"), accessState: "valid", needsReconnect: false },
  // FTR.NAB.CMN-0001 R11: every access state has its own footer
  { id: "i3", type: "mcp", name: "jira", title: "Jira", description: "Задачи и проекты компании.", mode: "personal", authKind: "oauth", readOnly: false, status: "available", connected: true, connectedAt: T("09:00", "01"), expiresAt: T("09:00", "20"), accessState: "reconnect", needsReconnect: true },
  { id: "i4", type: "mcp", name: "confluence", title: "Confluence", description: "Поиск и чтение страниц.", mode: "personal", authKind: "oauth", readOnly: false, status: "available", connected: true, connectedAt: T("09:00", "02"), expiresAt: null, accessState: "no_expiry", needsReconnect: false },
  { id: "i5", type: "mcp", name: "slack", title: "Slack", description: "Сообщения рабочего пространства.", mode: "personal", authKind: "oauth", readOnly: false, status: "available", connected: true, connectedAt: T("09:00", "02"), expiresAt: null, accessState: "expired", needsReconnect: false },
  { id: "i6", type: "mcp", name: "grafana", title: "Grafana", description: "Дашборды и алерты.", mode: "platform", readOnly: true, status: "available", connected: true, connectedAt: T("09:00", "02"), expiresAt: null, accessState: "none", needsReconnect: false },
  { id: "i2", type: "skill", name: "summary", title: "Сводка", description: "Краткое изложение длинных текстов.", mode: "platform", readOnly: true, status: "available", connected: false, connectedAt: null, expiresAt: null, accessState: "none", needsReconnect: false },
  // FTR.NAB.CMN-0011: a connected context with a missing required connection and a second one to replace it
  { id: "ctx1", type: "context", name: "analytics", title: "Аналитика CityDrive", description: "База знаний, метрики и процедуры аналитика каршеринга.",
    mode: null, readOnly: true, status: "available", connected: true, connectedAt: T("09:00", "02"), expiresAt: null, accessState: "none", needsReconnect: false,
    syncedAt: T("10:00", "02"), skillCount: 5, missingConnections: [{ name: "greenplum", required: true, purpose: "витрины, которых нет в ClickHouse" }] },
  { id: "ctx2", type: "context", name: "marketing", title: "Маркетинг", description: "Метрики кампаний, отчёты по каналам и канон маркетинга.",
    mode: null, readOnly: true, status: "available", connected: false, connectedAt: null, expiresAt: null, accessState: "none", needsReconnect: false,
    syncedAt: T("10:00", "01"), skillCount: 3, missingConnections: [] },
];
// FTR.NAB.CMN-0007 R7: the groups come with the row of the list; the role is the built-in «Administrators».
const users = [{ id: "u1", email: "ada@example.com", name: "Ада Лавлейс", isAdmin: true, status: "active", lastSeenAt: T("14:00"), createdAt: T("09:00", "01"), channels: ["telegram"],
    groups: [{ id: "g-sales", name: "Продажи", builtin: null }] },
  { id: "u2", email: "alan@example.com", name: "Алан Тьюринг", isAdmin: false, status: "invited", lastSeenAt: null, createdAt: T("09:00", "05"), channels: [],
    groups: [{ id: "g-sales", name: "Продажи", builtin: null }, { id: "g-legal", name: "Юристы", builtin: null }, { id: "g-ops", name: "Операции", builtin: null }, { id: "g-hr", name: "Найм", builtin: null }] },
  { id: "u3", email: "grace@example.com", name: "Грейс Хоппер", isAdmin: false, status: "blocked", lastSeenAt: T("10:00", "04"), createdAt: T("09:00", "02"), channels: [], groups: [] }];
// FTR.NAB.CMN-0002 design §3.3: the card of a user — the channels with their reasons and the access of the groups.
const userCardFor = (id) => ({ user: users.find((u) => u.id === id) ?? users[1], channels: [{ kind: "web", available: true, reason: "always" },
  { kind: "telegram", available: true, reason: "group" },
  { kind: "vkteams", available: false, reason: "disabled" }], groupAgents: [] });
const userAccess = { admin: false, groups: [{ id: "g-sales", name: "Продажи", builtin: null }],
  models: [{ connectionId: "c1", model: "sonnet", name: "Sonnet", connection: "Anthropic", via: ["g-sales"] }],
  defaultModel: { connectionId: "c1", model: "sonnet", source: "group", groupId: "g-sales" },
  channels: [{ kind: "telegram", via: ["g-sales"] }],
  catalogItems: [{ id: "a1", type: "mcp", title: "GitHub", mode: "personal", via: ["g-sales"] }] };
const commState = { allowed: false, consentAt: null };
// A service client with an address: the edit and the delete dialogs open from its card (FTR.NAB.CMN-0001 SVC-10, SVC-11).
const clients = [
  { id: "c1", name: "billing", url: "https://billing.example.org", clientId: "billing", agents: [], canDelegate: true, canImport: false,
    canArchive: false, canRestore: false, enabled: true, prevSecretExpiresAt: null, createdAt: "2026-01-12T09:00:00Z" },
];

// FTR.NAB.CHAT-0001 design §3.4: a connection of models and the list its provider
// gives — prices with a long tail that the table rounds.
const mdef = (id, name, extra = {}) => ({ id, name, contextWindow: 128000, maxTokens: 64000, reasoning: false, input: ["text"], tools: true, ...extra });
const providerModels = [
  mdef("deepseek-v4.1-flash", "DeepSeek V4.1 Flash", { input: ["text", "image"], reasoning: true, contextWindow: 1000000,
    cost: { input: 53.23, output: 159.67999999999998, cacheRead: 5.32, cacheWrite: 0 } }),
  mdef("GLM-5.3", "GLM-5.3", { reasoning: true, codemode: true, contextWindow: 200000, maxTokens: 200000,
    cost: { input: 141.92999999999998, output: 496.7599999999993, cacheRead: 0, cacheWrite: 0 } }),
  mdef("qwen3.8-27b", "qwen3.8-27b", { reasoning: true, contextWindow: 262144 }),
  mdef("nemotron-embed-1b", "nemotron-embed-1b", { embeddings: true, tools: false }),
];
const modelConnections = [
  { id: "mc1", name: "LiteLLM", type: "openai_compatible", baseUrl: "https://litellm.apps.citydrive.ru/v1", options: {}, keyLast4: "9f3a",
    enabled: true, status: "ok", statusReason: null, checkedAt: T("10:00"), refreshedAt: T("10:00"), createdAt: T("09:00", "01"), newCount: 1,
    identityHeaders: true,
    models: providerModels.slice(0, 3), discovered: [{ id: "glm-5.3-air", name: "GLM-5.3 Air", firstSeenAt: T("10:00") }] },
];
const connectionTypes = [
  { type: "deepseek", baseUrl: "https://api.deepseek.com/v1" },
  { type: "gigachat", scopes: ["GIGACHAT_API_PERS", "GIGACHAT_API_B2B", "GIGACHAT_API_CORP"], defaultScope: "GIGACHAT_API_CORP" },
  { type: "zai", endpoints: { general: "https://api.z.ai/api/paas/v4", coding: "https://api.z.ai/api/coding/paas/v4" } },
  { type: "openai_compatible", baseUrl: "" },
];

// The catalog of the administration (FTR.NAB.CMN-0006 design §3): a checked item
// with allowed tools, a file argument and a new tool of the server; the form of
// a new item shows the plate "Save and check".
const tool = (name, readOnly, stringArgs, description) => ({ name, readOnly, destructive: !readOnly, stringArgs, description });
const adminCatalog = [
  { id: "a1", type: "mcp", name: "docling", title: "Документы", description: "Разбор PDF, DOCX и сканов.",
    source: { kind: "url", url: "http://docling-mcp.mcp.svc:8080/mcp" }, mode: "platform", personalAuth: null,
    platformAuth: { Authorization: "…3f9a" }, readOnly: false, exposure: "deferred", published: true,
    status: "ok", statusReason: null, skills: [], syncedAt: null, checkedAt: T("11:42", "14"),
    tools: [tool("convert_document_into_docling_document", false, ["source"], "Convert a document from a URL or local path into a Docling document."),
      tool("export_docling_document_to_markdown", true, ["document_key"], "Export a cached Docling document to Markdown."),
      tool("get_overview_of_document_anchors", true, ["document_key"], "Overview of sections and items of a Docling document."),
      tool("list_cached_documents", true, [], "Return the keys of all Docling documents currently held in the cache."),
      tool("save_docling_document", false, ["document_key"], "Save a Docling document to disk."),
      tool("get_page_thumbnail", true, ["document_key"], "Thumbnail of a page.")],
    allowedTools: ["convert_document_into_docling_document", "export_docling_document_to_markdown", "get_overview_of_document_anchors"],
    fileArgs: [{ tool: "convert_document_into_docling_document", arg: "source" }], fileMaxBytes: 20971520,
    newTools: ["get_page_thumbnail"] },
  // FTR.NAB.ADM-0001 design §3.1: OAuth MCP found by the discovery
  { id: "a2", type: "mcp", name: "vk-workspace", title: "VK WorkSpace", description: "Почта и VK Teams.",
    source: { kind: "url", url: "https://ai.workspace.vk.ru/mcp" }, mode: "personal",
    personalAuth: { kind: "mcp_oauth", issuer: "https://ai.workspace.vk.ru", authorizeUrl: "https://ai.workspace.vk.ru/oauth/authorize",
      tokenUrl: "https://ai.workspace.vk.ru/oauth/token", resource: "https://ai.workspace.vk.ru/mcp", clientId: "nabu-7f3c2a", registeredAt: T("10:15", "13") },
    platformAuth: {}, readOnly: true, exposure: "deferred", published: true,
    status: null, statusReason: null, skills: [], syncedAt: null, checkedAt: null, tools: [], allowedTools: null, fileArgs: [], fileMaxBytes: 20971520, newTools: [],
    callbackUrl: "https://nabu.example/api/v1/oauth/callback/a2" },
  { id: "a3", type: "context", name: "citydrive-analytics", title: "Аналитика CityDrive",
    description: "База знаний, метрики и процедуры аналитика каршеринга.",
    source: { kind: "git", repo: "https://gitlab.company/dwh/ai-main.git", ref: "main" }, mode: null, personalAuth: null, platformAuth: {},
    readOnly: true, exposure: "deferred", published: true, status: "ok", statusReason: null,
    skills: ["ch-sql", "gp-sql", "mart-ba", "metric-movement", "citydrive-brand"], syncedAt: T("10:00", "02"), checkedAt: null, tools: [],
    allowedTools: null, fileArgs: [], fileMaxBytes: 20971520, newTools: [],
    context: { skillsPath: "skills", instructionsPath: "AGENTS.md", exclude: ["evals/", "tools/"], sizeBytes: 7864320, files: 119,
      connections: [{ name: "clickhouse", required: true, purpose: "SQL к ClickHouse" }, { name: "greenplum", required: true, purpose: "витрины GP" }] } },
];

// FTR.NAB.CMN-0007 design §3.1–3.2: the built-in groups and an ordinary one with its members.
const grants = { models: [{ connectionId: "c1", model: "sonnet" }], defaultModel: { connectionId: "c1", model: "sonnet" }, channels: ["telegram"], catalogItems: ["a1"] };
const userGroups = [
  { id: "g-admins", name: "Administrators", description: null, builtin: "admins", position: -1, memberCount: 1, grants: null, allEnabled: true },
  { id: "g-sales", name: "Продажи", description: "Отдел продаж", builtin: null, position: 1, memberCount: 2, grants, allEnabled: false },
  { id: "g-all", name: "All users", description: null, builtin: "all", position: 2147483647, memberCount: 3, grants: { ...grants, channels: [] }, allEnabled: false },
];
const members = [{ id: "u1", email: "ada@example.com", name: "Ада Лавлейс" }, { id: "u2", email: "alan@example.com", name: "Алан Тьюринг" }];

// FTR.NAB.CMN-0003 R11, R19: the chat commitments panel reads the plugin API;
// only the open commitments of the user and their people and topics are needed.
const commOn = { ...commState, allowed: true, consentAt: T("09:00", "01") };
const names = { p1: "Анна Петрова", p2: "Иван Соколов", t1: "Релиз 2.4", t2: "Бюджет" };
const cmPerson = (id) => ({ id, kind: "person", label: names[id], email: "" });
const cmTopic = (id) => ({ id, kind: "topic", label: names[id] });
const commitment = (id, text, direction, due, extra = {}) => ({ id, text, direction, person: null, topics: [], due, overdue: false, state: "open",
  closedBy: null, closedAt: null, origin: "collected", noteId: "n1", noteTitle: "Перенос выпуска 2.4", conversationId: null,
  basisUrl: "https://mail.example/m1", createdAt: T("09:00", "08"), ...extra });
const commitments = [
  commitment("c1", "Проверить формулировки заметок о выпуске", "mine", "2026-10-10", { overdue: true, person: cmPerson("p1"), topics: [cmTopic("t1")] }),
  commitment("c2", "Отправить смету на согласование", "mine", "2026-10-11", { person: cmPerson("p2"), topics: [cmTopic("t2")] }),
  commitment("c3", "Прислать смету по релизу", "mine", "2026-10-16", { person: cmPerson("p2"), origin: "chat", noteId: null, noteTitle: "",
    conversationId: "main", basisUrl: "" }),
  commitment("c4", "Вернуть правки по договору", "theirs", null, { person: cmPerson("p1") }),
];

function api(url, theme, comm) {
  const p = url.pathname;
  if (p === "/api/v1/me") return me(theme);
  if (p === "/api/v1/config") return config;
  if (p === "/api/v1/agent") return agent;
  if (p === "/api/v1/conversations") return { items: url.searchParams.get("archived") === "true" ? archived : conversations };
  let m = /^\/api\/v1\/conversations\/([^/]+)\/messages$/.exec(p);
  if (m) return { items: messages[m[1]] ?? [], nextCursor: m[1] === "main" ? "older" : null };
  if (p === "/api/v1/confirmations") return { items: confirmations.filter((c) => c.conversationId === url.searchParams.get("conversationId")) };
  if (p === "/api/v1/tasks") return { items: tasks, nextCursor: null };
  let tr = /^\/api\/v1\/tasks\/([^/]+)\/runs$/.exec(p);
  if (tr) return { items: tr[1] === "k3" ? [
    { id: "r1", startedAt: T("06:00", "12"), finishedAt: T("06:04", "12"), status: "succeeded", summary: "Сводка за 24.11–30.11 отправлена", messageId: "m2", errorClass: null, errorText: null, deliveryNote: null, model: "GigaChat 2 Max", modelNote: null },
    { id: "r2", startedAt: T("06:00", "05"), finishedAt: T("06:03", "05"), status: "succeeded", summary: "Сводка за 17–23.11 отправлена", messageId: "m2", errorClass: null, errorText: null, deliveryNote: null, model: "DeepSeek V4.1 Flash", modelNote: "model_unavailable" },
  ] : [], nextCursor: null };
  tr = /^\/api\/v1\/tasks\/([^/]+)$/.exec(p);
  if (tr) {
    const found = tasks.find((x) => x.id === tr[1]) ?? null;
    if (tr[1] === "k4" && found) {
      k4Reads += 1;
      return { ...found, instruction: `${found.instruction} · ${k4Reads}` };
    }
    return found;
  }
  if (p === "/api/v1/space") return space;
  if (p === "/api/v1/space/files") return { items: files, nextCursor: null };
  if (p === "/api/v1/space/tree") {
    const section = url.searchParams.get("section") ?? "";
    const path = url.searchParams.get("path") ?? "";
    if (section !== "other" || path) return { items: [], totalBytes: 0, totalFiles: 0 };
    const items = files.map((f) => ({ path: f.path, name: f.path.split("/").pop(), isDir: false, size: f.size, files: 0, modifiedAt: f.modifiedAt }));
    return { items, totalBytes: files.reduce((n, f) => n + f.size, 0), totalFiles: files.length };
  }
  if (p === "/api/v1/catalog") return { items: catalog };
  if (p === "/api/v1/channels") return { items: me().channels };
  if (p === "/api/v1/comm/state") return comm ? commOn : commState;
  if (comm && p === "/api/v1/commitments") {
    const person = url.searchParams.get("person");
    const topic = url.searchParams.get("topic");
    const directions = (url.searchParams.get("direction") ?? "").split(",").filter(Boolean);
    const items = url.searchParams.get("state") === "closed" ? [] : commitments
      .filter((c) => directions.length === 0 || directions.includes(c.direction))
      .filter((c) => !person || c.person?.id === person)
      .filter((c) => !topic || c.topics.some((x) => x.id === topic));
    return { items };
  }
  if (p === "/admin/api/v1/clients") return { items: clients };
  if (p === "/admin/api/v1/audit") return { items: auditRows, nextCursor: null };
  if (p === "/admin/api/v1/model-connections") return { items: modelConnections, types: connectionTypes };
  if (p === "/admin/api/v1/personal-models") return { default: { connectionId: "mc1", model: "deepseek-v4.1-flash", thinking: "off" },
    available: [{ connectionId: "mc1", model: "deepseek-v4.1-flash" }, { connectionId: "mc1", model: "GLM-5.3" }] };
  if (p === "/admin/api/v1/catalog") return { items: adminCatalog };
  if (p === "/admin/api/v1/groups") return { items: userGroups };
  if (/^\/admin\/api\/v1\/groups\/[^/]+\/members$/.test(p)) return { items: members, nextCursor: null };
  if (p === "/admin/api/v1/harnesses") return { items: [{ name: "pi", version: "1.3.0", status: "ok" }] };
  // FTR.NAB.CMN-0008: sandbox images
  if (p === "/admin/api/v1/sandbox/packages") return { items: sandboxPackages };
  if (p.startsWith("/admin/api/v1/sandbox/packages/")) return { ...sandboxPackages[0], reasons: [
    { text: "Распознать таблицу на фото накладной перед загрузкой в Excel", profile: "documents", at: T("10:00") },
    { text: "Найти и вырезать подписи на сканах договоров", profile: "documents", at: T("09:00", "10") }],
    daily: [3, 5, 1, 0, 6, 8, 4, 7, 11, 5, 9, 12, 9, 13].map((n, i) => ({ day: `2026-10-${String(i + 1).padStart(2, "0")}`, signals: n })), history: [] };
  if (p === "/admin/api/v1/sandbox/profiles") return sandboxProfiles;
  if (p === "/admin/api/v1/proxies") return { items: sandboxProxies };
  if (p === "/admin/api/v1/proxies/templates") return proxyTemplates;
  if (p === "/admin/api/v1/voice") return { configured: true, ok: true, url: "http://asr.nabu.svc:9000",
    stream: { configured: true, ok: true, engine: "gigaam", model: "v4_rnnt", languages: ["ru", "en"] } };
  if (p === "/admin/api/v1/users") return { items: url.searchParams.get("status") === "archived" ? [] : users };
  if (/^\/admin\/api\/v1\/users\/[^/]+$/.test(p)) return userCardFor(p.split("/").at(-1));
  if (/^\/admin\/api\/v1\/users\/[^/]+\/access$/.test(p)) return userAccess;
  return { items: [], nextCursor: null };
}

// the content of the attachments of the history (R34)
const files_ = {
  fa1: ["image/png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqH9cDwAE0QH6ziMKDgAAAABJRU5ErkJggg==", "base64")],
  fa2: ["text/markdown", Buffer.from("# Релиз 1.3\n\n- волна вместо микрофона\n- **предпросмотр** файлов\n")],
  fa3: ["text/csv", Buffer.from("date,requests,errors\n2026-10-13,1204,0.8\n2026-10-14,1377,0.6\n2026-10-15,1512,1.1\n")],
};

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".map": "application/json" };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  // The memory plugin talks through the plugin gateway (FTR.NAB.MEM-0004):
  // its API paths carry the plugin id; the mock keeps one table of routes.
  if (url.pathname.startsWith("/api/v1/plugins/memory/")) url.pathname = "/api/v1/" + url.pathname.slice("/api/v1/plugins/memory/".length);
  if (url.pathname.startsWith("/admin/api/v1/plugins/memory/")) url.pathname = "/admin/api/v1/" + url.pathname.slice("/admin/api/v1/plugins/memory/".length);
  const cookie = (name) => new RegExp(`(?:^|; )${name}=([^;]*)`).exec(req.headers.cookie ?? "")?.[1];
  if (url.pathname === "/config.json") { res.writeHead(404); return res.end(); }
  if (url.pathname === "/api/v1/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    // FTR.NAB.TSK-0001 R3: the panel of k4 gets one task.updated while the user edits
    // it; other screens close the stream at once, so it does not hold the virtual time
    // FTR.NAB.TSK-0001 R3: every stream of the panel of k4 carries one task.updated;
    // the task itself changes on every read, so a refetch after the event differs
    if (/task=k4/.test(req.headers.referer ?? "")) {
      res.write("retry: 600000\n\n");
      setTimeout(() => {
        res.write(`event: task.updated\ndata: ${JSON.stringify({ id: "k4" })}\n\n`);
        res.end();
      }, 1000);
      return;
    }
    // closed at once and not to be retried soon: an open stream would hold the virtual time of a headless screenshot
    return res.end("retry: 600000\n\n");
  }
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin/api/")) {
    // the discovery of the models of a connection: the dialog loads its table by this POST
    if (url.pathname === "/admin/api/v1/model-connections/discover" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ listed: true, models: providerModels }));
    }
    if (req.method !== "GET") { res.writeHead(204); return res.end(); }
    const att = /^\/api\/v1\/attachments\/([^/]+)$/.exec(url.pathname);
    if (att) {
      const f = files_[att[1]];
      if (!f) { res.writeHead(404, { "content-type": "application/json" }); return res.end('{"error":{"code":"not_found","message":"attachment not found"}}'); }
      res.writeHead(200, { "content-type": "application/octet-stream", "x-content-type-options": "nosniff" });
      return res.end(f[1]);
    }
    if (url.pathname === "/api/v1/space/files/content") {
      res.writeHead(200, { "content-type": "application/octet-stream", "x-content-type-options": "nosniff" });
      return res.end(url.searchParams.get("path") === "notes/план.md" ? "# План\n\n- ревью спецификации\n- **релиз** в пятницу\n" : "");
    }
    if (url.pathname === "/api/v1/me" && cookie("mock-auth") === "0") { res.writeHead(401, { "content-type": "application/json" }); return res.end('{"error":{"code":"unauthenticated","message":"sign in"}}'); }
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(api(url, cookie("mock-theme"), cookie("mock-comm") === "1")));
  }
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
  res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, "0.0.0.0", () => console.log(`mock ${DIST} on ${PORT}`));
