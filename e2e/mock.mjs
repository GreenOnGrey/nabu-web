// A mock of the Nabu API with fixed data that serves one build of nabu-web — the
// server of the screen comparison (FTR.NAB.CMN-0005 qa §5, NAB-01):
//   DIST=<dist of a build> PORT=<n> node e2e/mock.mjs
// The state of a request comes with its cookies, so screens are shot in parallel:
//   mock-theme=light|dark   the theme of the profile
//   mock-auth=0             a visitor: /api/v1/me answers 401 and the app shows sign-in
//   mock-comm=1             the memory of communications is on, with people, topics and their graph
//   mock-usage=goal|events  the report of the catalog: the goal window or the administration log
//   mock-collect-model=deepseek  the model of the collection is behind a DeepSeek connection
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const DIST = path.resolve(process.env.DIST ?? "dist");
/** One second of silence, 8 kHz mono 8 bit (PCM), in a WAV container. */
const WAV = (() => {
  const data = Buffer.alloc(8000, 128);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8);
  head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
})();
const PORT = Number(process.env.PORT ?? 5300);
const T = (hm, day = "11") => `2026-10-${day}T${hm}:00Z`;

const me = (theme = "light") => ({ id: "u1", email: "ada@example.com", name: "Ада Лавлейс", isAdmin: true, language: "ru", theme, timezone: "Europe/Moscow",
  channels: [{ kind: "telegram", available: true, reason: "all_users", binding: { account: "@ada", boundAt: T("09:00", "01") } }, { kind: "email", available: true, reason: "always", address: "ada@nabu.example" }] });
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
  // FTR.NAB.ADM-0001 R10: a run of the collection that stopped at the limit of a chat
  { id: "k2", title: "", instruction: "", schedule: { kind: "cron", cron: "17 8-19 * * *", timezone: "Europe/Moscow", human: "Каждый час" }, channel: "web", status: "active", nextRunAt: T("14:17"), failures: 0, pauseReason: null,
    lastRun: { at: T("13:17"), status: "ok", summary: "messages:42 notes:7\ntruncated:{\"tech-devs\":1000}" }, createdAt: T("09:00", "01"), kind: "memory_collect", pauseKind: null,
    settings: { interval: "1h", roundTheClock: false }, model: null },
];
const memories = [{ id: "y1", text: "Предпочитает краткие ответы.", source: "agent", pinned: true, createdAt: T("09:00", "02"), updatedAt: T("09:00", "02") },
  { id: "y2", text: "Работает в часовом поясе Москвы.", source: "user", pinned: false, createdAt: T("09:00", "03"), updatedAt: T("09:00", "03") }];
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
const commState = { allowed: false, available: false, consentAt: null, retentionMonths: 3, retentionDays: 90, compact: { lastAt: null }, semantic: false, sources: [],
  subordinates: { enabled: false, count: 0 }, meetings: { enabled: false, active: 0, queued: 0 },
  collect: { status: "off", pauseKind: null, nextRunAt: null, backfill: null, budgetUsedPct: 0 }, counts: { notes: 0, openCommitments: 0 } };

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

// FTR.NAB.CHAT-0005 design §3.1–§3.8: the tab «Usage» of the catalog — the report,
// the tiles, the candidates for review and the pins.
// The fixture is one answer of the server, not a bag of pretty numbers: the tiles are derived
// from the rows below (R16) and no row or candidate encodes a state the rules forbid
// (R8, R10, R11, R13, R15, R20). `assertUsageFixture` keeps both promises when the mock
// starts: a shot of the tab on a mock that contradicts itself proves nothing.
const usageMeta = {
  dataFrom: "2026-09-01", updatedAt: T("14:45"),
  ready: { quick: true, hints: true, goal: false, observationDays: 40, observationLeft: 50 },
  windows: { hintDays: 30, referenceDays: 90, goalDays: 90, drilldownDays: 31 },
  thresholds: { unusedDays: 30, referenceDays: 90, pinDays: 90, singleUserMax: 1, errorsShare: 0.7, errorsMinCalls: 20,
    authShare: 0.5, authMinCalls: 20, toolsCandidate: 10 },
  goalMetric: { value: null, baseline: null, delta: null, verifiedManuallyAt: null },
  windowClamped: false,
};
// The tab opens on the last 30 days (R2) and the first day of data is the first of September
// (R6): an item published then is available in every day of that period, is older than the
// 30-day hint window (R8) and is not «young» (R13). A date inside the period would leave
// `availableDays` below the window and forbid the very hint the row carries.
const PERIOD_DAYS = 30;
const catalogUsageRow = (over) => ({ itemId: "a1", itemName: "docling", itemType: "mcp", mode: "platform", published: true,
  publishedAt: "2026-09-01T10:00:00Z", unpublishedAt: null, deletedAt: null, toolCount: 3, calls: 0, adminCalls: 0, serviceCalls: 0,
  users: 0, sessions: 0, ok: 0, errorsByCode: {}, authCalls: 0, deniedCalls: 0, p50Ms: null, p95Ms: null, lastCallAt: null,
  calls90: 0, availableDays: PERIOD_DAYS, hints: [], state: "active", confirmationsRejected: null,
  groups: [{ groupId: "g-sales", groupName: "Продажи", builtin: null, calls: 0 }], ...over });
const usageRows = [
  // R8: an explicit grant and 0 calls over 30 available days; granted to «Все пользователи» only,
  // so a filter by «Продажи» drops it and the filter is visible in the table
  catalogUsageRow({ hints: ["unused"], state: "unused", groups: [{ groupId: "g-all", groupName: "All users", builtin: "all", calls: 0 }] }),
  catalogUsageRow({ itemId: "u2", itemName: "github", toolCount: 12, calls: 310, adminCalls: 12, serviceCalls: 40, users: 7,
    sessions: 22, ok: 302, errorsByCode: { tool_error: 4, transport_error: 2, denied: 2 }, authCalls: 0, deniedCalls: 2,
    p50Ms: 420, p95Ms: 2600, lastCallAt: T("11:00", "02"), calls90: 940 }),
  // R9, R10: 36 of 60 calls ended with an auth error — «many auth» without «only errors»:
  // auth stays out of the denominator of the success share, the remaining 14 of 24 are below 70 %
  catalogUsageRow({ itemId: "u3", itemName: "figma", mode: "personal", toolCount: 6, calls: 60, adminCalls: 2, users: 3, sessions: 9, ok: 14,
    errorsByCode: { tool_error: 8, transport_error: 2, auth: 36 }, authCalls: 36, p50Ms: 1200, p95Ms: 8400,
    lastCallAt: T("16:20", "02"), calls90: 120, hints: ["errors_only"], state: "errors_only" }),
  // R11: no calls in the 30-day window, but calls in the 90-day reference
  catalogUsageRow({ itemId: "u4", itemName: "confluence", toolCount: 8, calls: 0, calls90: 21,
    lastCallAt: "2026-09-05T10:00:00Z", hints: ["unused", "dormant"], state: "dormant" }),
  // R24: a skill counts explicit activations and sessions and never gets «unused»
  catalogUsageRow({ itemId: "u5", itemName: "go-service-conventions", itemType: "skill", mode: null, toolCount: null, calls: 5,
    users: 2, sessions: 3, ok: 5, calls90: 5, lastCallAt: T("14:40", "05"), groups: [] }),
  // R15: a failed check means «unavailable» and no hint; the last successful one was two days ago
  catalogUsageRow({ itemId: "u6", itemName: "kubernetes", toolCount: 8, calls: 3, users: 1, sessions: 1, ok: 1,
    errorsByCode: { tool_error: 2 }, p50Ms: 900, p95Ms: 3000, lastCallAt: T("10:00", "09"), calls90: 3,
    state: "unavailable", groups: [{ groupId: "g-sales", groupName: "Продажи", builtin: null, calls: 3 }] }),
  // R23, ACT-06: withdrawn on 5 October — hidden by default, and under «включая снятые»
  // it comes back with the date of the withdrawal and without hints
  catalogUsageRow({ itemId: "u7", itemName: "yandex-mail", toolCount: 4, published: false, publishedAt: null,
    unpublishedAt: T("09:00", "05"), availableDays: 0, state: "unpublished", hints: [], groups: [] }),
  // R23: calls of a server that is not in the catalog — no groups, no publication, outside the tops
  catalogUsageRow({ itemId: "00000000-0000-0000-0000-000000000000", itemName: "postgres-legacy", itemType: "unknown", mode: null,
    published: false, publishedAt: null, toolCount: null, calls: 20, users: 3, sessions: 4, ok: 2,
    errorsByCode: { transport_error: 18 }, p50Ms: 2100, p95Ms: 9800, lastCallAt: T("03:10", "06"), calls90: 20,
    availableDays: 0, hints: [], state: "active", groups: [] }),
];
const usageTiles = {
  // R14: the goal needs 90 days of data — until then the tile is a progress of the observation
  deadShare: { value: null, dead: null, total: null, baseline: null, delta: null, verifiedManuallyAt: null, droppedOut: null },
  // R17: the tools of the published positions — docling has three allowed tools in the catalog
  publishedToolCount: { value: 37, trend: [{ day: "2026-09-01", value: 37 }, { day: "2026-10-01", value: 37 }] },
  // R16: sum(ok) / (sum(calls) − sum(authCalls) − sum(deniedCalls)) over the rows above,
  // «outside the catalog» included: 324 / (398 − 36 − 2)
  platformSuccess: { value: 0.9, denied: 2, auth: 36, trend: [{ day: "2026-09-01", value: 0.88 }, { day: "2026-10-01", value: 0.9 }] },
  resolvedCandidates: { value: 0.33, resolved: 1, candidates: 3, target: 0.3, note: "not_goal" },
  topCalls: [{ itemId: "u2", itemName: "github", calls: 310 }, { itemId: "u3", itemName: "figma", calls: 60 }],
  topErrors: [{ itemId: "u3", itemName: "figma", code: "tool_error", calls: 8 }, { itemId: "u2", itemName: "github", code: "tool_error", calls: 4 }],
  unusedCount: 2, pinnedUnused: 0,
};
const usageCandidates = [
  // R10: 36 auth calls of 60 — the share and the minimum of calls are both met
  { itemId: "u3", itemName: "figma", itemType: "mcp", reasons: ["many_auth", "tools_overlap"], lastOkAt: null, calls: 60, authShare: 0.6, tools: 6 },
  // R20: 12 tools of the position is over the threshold of 10
  { itemId: "u2", itemName: "github", itemType: "mcp", reasons: ["tools_many", "tools_overlap"], lastOkAt: null, calls: 310, authShare: 0, tools: 12 },
  // R15: the date of the last successful check, never later than the report itself
  { itemId: "u6", itemName: "kubernetes", itemType: "mcp", reasons: ["unavailable"], lastOkAt: T("10:00", "09"), calls: 3, authShare: null, tools: 8 },
];
const usagePins = { items: [], nextCursor: null };

// R16, TIL-01: ninety days of aggregates — the goal tile shows its value, not the progress of
// the observation, and the trends start on the first day of data.
const goalMeta = { ...usageMeta, dataFrom: "2026-07-13",
  ready: { quick: true, hints: true, goal: true, observationDays: 90, observationLeft: 0 },
  goalMetric: { value: 15.0, baseline: 22.5, delta: -7.5, verifiedManuallyAt: "2026-10-01" } };
const goalTiles = { ...usageTiles, deadShare: { value: 15.0, dead: 6, total: 40, baseline: 22.5, delta: -7.5,
  verifiedManuallyAt: "2026-10-01", droppedOut: { total: 3, withCalls: 1 } } };

// R31, ACT-16: the administration log after a withdrawal, a publication and a grant revocation.
// Newest first, as GET /admin-log answers; the reason and the author are what the feed shows.
const adminLog = [
  { id: 3, at: T("14:10"), actorEmail: "evgeny@example.com", action: "catalog.grant.revoke", target: "catalog_item:a1",
    before: null, after: { reason: "Бухгалтерия перешла на Jira", groupName: "Бухгалтерия", removedConnections: 3, pausedCollectionTasks: 1 } },
  { id: 2, at: T("14:05"), actorEmail: "evgeny@example.com", action: "catalog.publish", target: "catalog_item:a1",
    before: { published: false }, after: { reason: "миграция завершена", published: true } },
  { id: 1, at: T("14:00"), actorEmail: "ada@example.com", action: "catalog.unpublish", target: "catalog_item:a1",
    before: { published: true }, after: { reason: "переходим на Jira", removedConnections: 12, pausedCollectionTasks: 4 } },
];

// ─── the rules the fixture may not break (R8, R10, R11, R13, R15, R16, R20) ───
/** The seven reasons of «candidates for review» (R20, design §3.2). */
const CANDIDATE_REASONS = ["not_granted", "tools_overlap", "tools_many", "new_position", "service_only", "many_auth", "unavailable"];
/** The states that are also a hint of the table (R8–R11). */
const HINT_STATES = ["unused", "dormant", "single_user", "errors_only"];

function assertUsageFixture(meta = usageMeta, tiles = usageTiles) {
  const fail = (what) => { throw new Error(`e2e/mock.mjs: ${what}`); };
  const at = (iso) => Date.parse(iso);
  const t = meta.thresholds;
  const updated = at(meta.updatedAt);
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  const outside = (r) => r.itemType === "unknown";
  const items = usageRows.filter((r) => !outside(r));

  // R16: the tile is exactly the formula of the tech spec over the rows, «outside the catalog» included
  const calls = sum(usageRows, (r) => r.calls);
  const auth = sum(usageRows, (r) => r.authCalls);
  const denied = sum(usageRows, (r) => r.deniedCalls);
  const share = Math.round((sum(usageRows, (r) => r.ok) / (calls - auth - denied)) * 1000) / 1000;
  if (tiles.platformSuccess.value !== share) fail(`platformSuccess.value ${tiles.platformSuccess.value} is not ${share} (R16)`);
  if (tiles.platformSuccess.auth !== auth || tiles.platformSuccess.denied !== denied) fail("platformSuccess.auth/denied differ from the rows (R16)");

  for (const r of usageRows) {
    const errors = sum(Object.values(r.errorsByCode), (n) => n);
    if (r.ok + errors !== r.calls) fail(`${r.itemName}: ok + errorsByCode is not calls (${r.ok} + ${errors} ≠ ${r.calls})`);
    if ((r.errorsByCode.auth ?? 0) !== r.authCalls) fail(`${r.itemName}: authCalls is not errorsByCode.auth`);
    if ((r.errorsByCode.denied ?? 0) !== r.deniedCalls) fail(`${r.itemName}: deniedCalls is not errorsByCode.denied`);
    if (r.adminCalls > r.calls || r.serviceCalls > r.calls) fail(`${r.itemName}: adminCalls/serviceCalls exceed calls`);
    if (r.calls90 < r.calls) fail(`${r.itemName}: calls90 is below calls`);
    // R17: «tools of the position» is the list of the allowed tools the catalog holds
    const item = adminCatalog.find((i) => i.id === r.itemId);
    if (item && r.toolCount !== (item.allowedTools?.length ?? 0)) fail(`${r.itemName}: toolCount ${r.toolCount} differs from the allowed tools of the catalog (${item.allowedTools?.length ?? 0})`);
    for (const iso of [r.publishedAt, r.unpublishedAt, r.lastCallAt]) {
      if (iso !== null && at(iso) > updated) fail(`${r.itemName}: ${iso} is later than meta.updatedAt (R13, R15)`);
    }
    // R13: the available days come from the publication intervals; the tab shows 30 of them at most
    if (r.availableDays > PERIOD_DAYS) fail(`${r.itemName}: availableDays ${r.availableDays} exceeds the period of the tab`);
    if (!r.published && (r.availableDays !== 0 || r.publishedAt !== null)) fail(`${r.itemName}: an unpublished item has available days (R13)`);
    // R8, R13: «unused» needs 0 calls and the whole hint window of availability; «young» forbids it
    const ageDays = r.publishedAt === null ? 0 : Math.floor((updated - at(r.publishedAt)) / 86_400_000);
    if (r.hints.includes("unused")) {
      if (r.itemType === "skill") fail(`${r.itemName}: a skill never gets «unused» (R24)`);
      if (r.state === "unavailable") fail(`${r.itemName}: an unavailable item never gets «unused» (R15)`);
      if (r.calls !== 0 || r.adminCalls !== 0) fail(`${r.itemName}: «unused» with calls (R8)`);
      if (ageDays < t.unusedDays || r.availableDays < t.unusedDays) fail(`${r.itemName}: «unused» before the hint window is filled (R8, R13)`);
    }
    if (HINT_STATES.includes(r.state) && !r.hints.includes(r.state)) fail(`${r.itemName}: the state ${r.state} without its hint`);
    // R11: «затихла» — no calls in the hint window, at least one in the reference window
    if (r.state === "dormant" && !(r.calls === 0 && r.calls90 > 0)) fail(`${r.itemName}: «dormant» contradicts the calls (R11)`);
    // R9: «только ошибки» — the success share below the threshold at enough actual calls
    if (r.state === "errors_only") {
      const actual = r.calls - r.authCalls - r.deniedCalls;
      if (!(r.ok / actual < t.errorsShare && actual >= t.errorsMinCalls)) fail(`${r.itemName}: «errors_only» contradicts the thresholds (R9)`);
    }
    if (r.state === "unavailable" && r.hints.length > 0) fail(`${r.itemName}: an unavailable item carries hints (R15)`);
  }

  // R20, R10, R15: every reason of a candidate follows from its row and the thresholds
  for (const c of usageCandidates) {
    const row = usageRows.find((r) => r.itemId === c.itemId);
    if (!row) fail(`candidate ${c.itemName} is not among the rows of the report`);
    if (c.calls !== row.calls) fail(`candidate ${c.itemName}: calls ${c.calls} differ from the row (${row.calls})`);
    if (c.tools !== row.toolCount) fail(`candidate ${c.itemName}: tools ${c.tools} differ from the toolCount of the row (${row.toolCount})`);
    // a static reason is not a hint: an item of the panel never says «unused» in the table (R20)
    if (row.hints.includes("unused")) fail(`candidate ${c.itemName}: an item of the panel carries the hint «unused» (R20)`);
    if (c.lastOkAt !== null && at(c.lastOkAt) > updated) fail(`candidate ${c.itemName}: lastOkAt is later than meta.updatedAt (R15)`);
    for (const reason of c.reasons) {
      if (!CANDIDATE_REASONS.includes(reason)) fail(`candidate ${c.itemName}: unknown reason ${reason}`);
      if (reason === "not_granted" && row.groups.length > 0) fail(`candidate ${c.itemName}: «not_granted» of an item with a granted group (R20)`);
      if (reason === "tools_many" && !(c.tools !== null && c.tools >= t.toolsCandidate)) fail(`candidate ${c.itemName}: «tools_many» below ${t.toolsCandidate} (R20)`);
      if (reason === "unavailable" && row.state !== "unavailable") fail(`candidate ${c.itemName}: «unavailable» of an available item (R15)`);
      if (reason === "many_auth" && !(c.authShare !== null && c.authShare >= t.authShare && c.calls >= t.authMinCalls)) fail(`candidate ${c.itemName}: «many_auth» below the thresholds (R10)`);
    }
    if (c.authShare !== null && row.calls > 0 && c.authShare !== row.authCalls / row.calls) fail(`candidate ${c.itemName}: authShare ${c.authShare} differs from the row (${row.authCalls / row.calls})`);
  }
  if (tiles.resolvedCandidates.candidates !== usageCandidates.length) fail("resolvedCandidates.candidates differ from the panel (R16)");
  if (tiles.resolvedCandidates.value !== Math.round((tiles.resolvedCandidates.resolved / usageCandidates.length) * 100) / 100) fail("resolvedCandidates.value is not resolved/candidates (R16)");

  // R16: the other tiles count the same rows; out-of-catalog rows stay outside the tops (R23)
  if (tiles.unusedCount !== usageRows.filter((r) => r.hints.includes("unused")).length) fail("unusedCount differs from the rows with the hint");
  if (tiles.pinnedUnused !== usagePins.items.filter((p) => p.effective).length) fail("pinnedUnused differs from the effective pins");
  if (tiles.publishedToolCount.value !== sum(items.filter((r) => r.published && r.itemType === "mcp"), (r) => r.toolCount ?? 0)) fail("publishedToolCount differs from the tools of the published items");
  const topCalls = [...items].filter((r) => r.calls > 0).sort((a, b) => b.calls - a.calls).slice(0, tiles.topCalls.length);
  const key = (x) => `${x.itemId}:${x.calls}`;
  if (tiles.topCalls.map(key).join() !== topCalls.map(key).join()) fail(`topCalls ${tiles.topCalls.map(key)} differ from the rows ${topCalls.map(key)}`);
  const codes = items
    .flatMap((r) => Object.entries(r.errorsByCode)
      .filter(([code, n]) => code !== "auth" && code !== "denied" && n > 0)
      .map(([code, n]) => ({ itemId: r.itemId, code, calls: n })))
    .sort((a, b) => b.calls - a.calls).slice(0, tiles.topErrors.length);
  const codeKey = (x) => `${x.itemId}:${x.code}:${x.calls}`;
  if (tiles.topErrors.map(codeKey).join() !== codes.map(codeKey).join()) fail(`topErrors ${tiles.topErrors.map(codeKey)} differ from the rows ${codes.map(codeKey)}`);
  if (!meta.ready.goal && (tiles.deadShare.value !== null || tiles.deadShare.dead !== null)) fail("deadShare before the goal window is filled (R6, R14)");

  // R6, R7: the readiness of the meta follows the observation and the windows
  const observed = Math.floor((updated - at(`${meta.dataFrom}T00:00:00Z`)) / 86_400_000);
  if (meta.ready.observationDays !== observed) fail(`observationDays ${meta.ready.observationDays} differ from ${observed}`);
  if (meta.ready.observationLeft !== meta.windows.goalDays - observed) fail("observationLeft is not the rest of the goal window");
  if (meta.ready.hints !== (observed >= t.unusedDays)) fail("ready.hints contradicts the hint window (R6)");
  if (meta.ready.goal !== (observed >= meta.windows.goalDays)) fail("ready.goal contradicts the goal window (R6)");
}
assertUsageFixture();
assertUsageFixture(goalMeta, goalTiles);


// FTR.NAB.CMN-0007 design §3.1–3.2: the built-in groups and an ordinary one with its members.
const grants = { models: [{ connectionId: "c1", model: "sonnet" }], defaultModel: { connectionId: "c1", model: "sonnet" }, channels: ["telegram"], catalogItems: ["a1"] };
const userGroups = [
  { id: "g-admins", name: "Administrators", description: null, builtin: "admins", position: -1, memberCount: 1, grants: null, allEnabled: true },
  { id: "g-sales", name: "Продажи", description: "Отдел продаж", builtin: null, position: 1, memberCount: 2, grants, allEnabled: false },
  { id: "g-all", name: "All users", description: null, builtin: "all", position: 2147483647, memberCount: 3, grants: { ...grants, channels: [] }, allEnabled: false },
];
const members = [{ id: "u1", email: "ada@example.com", name: "Ада Лавлейс" }, { id: "u2", email: "alan@example.com", name: "Алан Тьюринг" }];

// FTR.NAB.CMN-0003 R19: the memory of communications on, and the graph of its people and topics.
const commOn = { ...commState, allowed: true, available: true, consentAt: T("09:00", "01"), compact: { lastAt: T("03:10", "16") },
  subordinates: { enabled: true, count: 2 }, meetings: { enabled: true, active: 2, queued: 2 },
  collect: { ...commState.collect, status: "active" }, counts: { notes: 42, openCommitments: 3 } };
// FTR.NAB.ADM-0001 R8: the source of the collection with its muted groups (mock-muted-groups: one returned or none)
const vkSource = { itemId: "vk-1", source: "vkteams", title: "VK Teams", connected: true, enabled: true };
const tag = (id, kind, label, notes, links) => ({ id, kind, label, notes, links, days: notes });
const commGraph = {
  nodes: [tag("p1", "person", "Анна Петрова", 14, 4), tag("p2", "person", "Иван Соколов", 9, 3), tag("p3", "person", "Мария Ли", 3, 1),
    tag("t1", "topic", "Релиз 2.4", 12, 3), tag("t2", "topic", "Бюджет", 6, 2), tag("t3", "topic", "Найм", 2, 1)],
  edges: [{ a: "p1", b: "t1", notes: 6, days: 4 }, { a: "p2", b: "t1", notes: 3, days: 3 }, { a: "p1", b: "t2", notes: 2, days: 2 },
    { a: "p3", b: "t3", notes: 1, days: 1 }, { a: "p2", b: "t2", notes: 1, days: 1 }, { a: "p1", b: "p2", notes: 2, days: 2 }],
  totalNodes: 6,
  totalEdges: 6,
};
// FTR.NAB.CMN-0003 R11 (design §3.6, decision 25): collected commitments and one the agent saved in the chat.
const cmPerson = (id) => { const n = commGraph.nodes.find((x) => x.id === id); return { id, kind: "person", label: n.label, email: "" }; };
const cmTopic = (id) => { const n = commGraph.nodes.find((x) => x.id === id); return { id, kind: "topic", label: n.label }; };
const commitment = (id, text, direction, due, extra = {}) => ({ id, text, direction, person: null, topics: [], due, overdue: false, state: "open",
  closedBy: null, closedAt: null, origin: "collected", noteId: "n1", noteTitle: "Перенос выпуска 2.4", conversationId: null,
  basisUrl: "https://mail.example/m1", createdAt: T("09:00", "08"), ...extra });
const commitments = [
  commitment("c1", "Проверить формулировки заметок о выпуске", "mine", "2026-10-10", { overdue: true, person: cmPerson("p1"), topics: [cmTopic("t1")] }),
  commitment("c2", "Отправить смету на согласование", "mine", "2026-10-11", { person: cmPerson("p2"), topics: [cmTopic("t2")] }),
  commitment("c3", "Прислать смету по релизу", "mine", "2026-10-16", { person: cmPerson("p2"), origin: "chat", noteId: null, noteTitle: "",
    conversationId: "main", basisUrl: "" }),
  commitment("c4", "Вернуть правки по договору", "theirs", null, { person: cmPerson("p3") }),
  // FTR.NAB.MEM-0002 R5: the fourth direction — what a chosen subordinate owes
  commitment("c5", "Прислать смету клиенту", "subordinate", "2026-10-12", { person: cmPerson("p1"), topics: [cmTopic("t1")] }),
];
// FTR.NAB.MEM-0003 R5: the commitment the confirmed proposal leaves in the note, with its person
let meetingConfirmed = false;
const savedMeetingCommitment = commitment("c9", "Прислать смету до пятницы", "theirs", "2026-11-20",
  { person: cmPerson("p1"), origin: "meeting", noteId: "n5", noteTitle: "Согласование релиза 2.3", basisUrl: "/memory?tab=comm&note=n5&at=754" });
const personEmail = { p1: "anna@example.com", p2: "ivan@example.com", p3: "" };
const manyPersonNames = ["Анна Петрова", "Иван Соколов", "Мария Ли", "Пётр Орлов", "Лена Ким", "Олег Зайцев", "Даша Волкова", "Тимур Ахметов"];
const commTags = (kind) => ({ items: commGraph.nodes.filter((n) => n.kind === kind).map(({ id, kind: k, label, notes, days }) => ({ id, kind: k, label, notes, days })) });
const people = (q, hasEmail) => {
  const fold = (s) => s.toLowerCase().replaceAll("ё", "е");
  return commTags("person").items
    .map((p) => ({ ...p, email: personEmail[p.id] ?? "" }))
    .filter((p) => !hasEmail || p.email !== "")
    .filter((p) => !q || fold(p.label).includes(fold(q)) || fold(p.email).includes(fold(q)));
};

// FTR.NAB.MEM-0001 R1, R17, R18 (design §3.1, §3.2): the records of four levels, one of them compacted.
const note = (id, level, title, from, to, days, messages, extra = {}) => ({ id, title, excerpt: "Обсудили сроки и договорились о следующем шаге.",
  source: "mail", itemId: "i1", firstAt: T("09:00", "01"), lastAt: T("18:20", from.slice(8)), timePrecision: "minute", messageCount: messages,
  people: [cmPerson("p1")], topics: [cmTopic("t1")], openCommitments: 1, userEdited: false, level, periodFrom: from, periodTo: to, days,
  sourceUrl: "https://mail.example/thread/1", compactedFrom: null, compactedAt: null, ...extra });
// FTR.NAB.CMN-0003 design §3.3, decision 28: a note with more people and topics than a row of the table shows
const manyPeople = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"].map((id, k) => ({ id, kind: "person", label: manyPersonNames[k], email: "" }));
const manyTopics = ["Релиз 2.4", "Бюджет", "Найм", "Аудио", "Форматы"].map((label, k) => ({ id: `t${k + 1}`, kind: "topic", label }));
const commNotes = [
  // FTR.NAB.MEM-0003 R4: a meeting is a record of the same table, with the level «Meeting»
  // the length of a meeting in the table is the span of the note, as the real answer has it: the recording, not the day
  note("n5", "meeting", "Согласование релиза 2.3", "2026-10-14", "2026-10-14", 1, 0, { source: "meeting", itemId: "mt4", openCommitments: 0,
    firstAt: T("10:00", "14"), lastAt: T("10:45", "14"), people: [cmPerson("p1"), cmPerson("p2")] }),
  note("n1", "day", "Перенос выпуска 2.4", "2026-10-14", "2026-10-14", 1, 8, { people: manyPeople, topics: manyTopics }),
  note("n2", "week", "Неделя 10–16 октября", "2026-10-10", "2026-10-16", 7, 42, { compactedFrom: 5, compactedAt: T("03:10", "17") }),
  note("n3", "month", "Октябрь 2026", "2026-10-01", "2026-10-31", 31, 180, { compactedFrom: 4, compactedAt: T("03:10", "18") }),
  note("n4", "thread", "Смета по релизу", "2026-10-03", "2026-10-19", 9, 64, { compactedFrom: 2, compactedAt: T("03:10", "19") }),
];
// FTR.NAB.MEM-0003 R2, R5: the queue, the failed recording and a ready one with proposals.
const meeting = (id, title, status, extra = {}) => ({ id, title, status, position: 0, meetingAt: T("10:00", "14"), queuedAt: T("11:00", "14"),
  startedAt: status === "queued" ? null : T("11:05", "14"), finishedAt: status === "ready" ? T("11:50", "14") : null, durationSeconds: 2700,
  language: "ru", audioSize: 42000000, audioMime: "audio/mp4", engine: "whisper", model: "large-v3-turbo", errorClass: null, noteId: null,
  proposals: [], costUsd: 0.12, createdAt: T("11:00", "14"), ...extra });
const meetings = [
  meeting("mt1", "Планёрка по релизу 2.3", "transcribing", { startedAt: T("11:05", "14") }),
  meeting("mt2", "Интервью с клиентом", "queued", { position: 2, startedAt: null, durationSeconds: 0 }),
  meeting("mt3", "Созвон по договору", "failed", { errorClass: "model", startedAt: null, durationSeconds: 0 }),
  meeting("mt4", "Согласование релиза 2.3", "ready", { noteId: "n5", finishedAt: T("11:50", "14") }),
];
const meetingProposals = [
  { index: 0, text: "Прислать смету до пятницы", owe: "person", personName: "Анна Петрова", personEmail: "anna@example.com", subordinate: true, due: "2026-11-20", at: 754, saved: false, skipped: false },
  { index: 1, text: "Согласовать договор с юристами", owe: "mine", personName: "", due: null, at: 1270, saved: false, skipped: false },
];
const meetingDetail = (id) => {
  const m = meetings.find((x) => x.id === id) ?? meetings[3];
  if (m.status !== "ready") return m;
  return { ...m, proposals: meetingProposals };
};
// the confirmed proposals of the note: the POST of the form saves them (FTR.NAB.MEM-0003 R5)
const meetingSaved = { ...meetings[3], proposals: meetingProposals.map((p) => ({ ...p, saved: true })) };
const commNote = (id) => {
  const n = commNotes.find((x) => x.id === id) ?? commNotes[1];
  const msgs = Array.from({ length: Math.min(n.messageCount, 6) }, (_, k) => ({ id: `m${k}`, author: k % 2 ? "ada@example.com" : "Иван Соколов",
    sentAt: T("10:0" + (k % 10), "12"), title: "Re: " + n.title, url: "https://mail.example/m" + k, key: k < 2 }));
  const cms = n.id === "n5" && meetingConfirmed ? [savedMeetingCommitment, ...commitments] : commitments;
  return { ...n, summary: "Решили перенести выпуск на неделю и вернуться к смете после согласования.", appended: [], messages: msgs, commitments: cms };
};

// FTR.NAB.MEM-0001 R25, R26 (design §3.7): the month of the memory of communications — cards, charts, blocks, users.
// The numbers are invented; the day of the month drives them so two builds show the same picture.
const usageDay = (i) => ({ day: `2026-10-${String(i).padStart(2, "0")}`, costCollect: Math.round((8 + (i % 5) * 3) * 10) / 10,
  costCompact: Math.round((2 + (i % 3) * 4) * 10) / 10, messages: 120 + ((i * 37) % 260), created: 3 + ((i * 7) % 11),
  levels: { day: 2 + ((i * 5) % 13), week: i % 4, month: i % 3 === 0 ? 1 : 0, thread: i % 5 === 0 ? 1 : 0, meeting: i % 6 === 0 ? 1 : 0 },
  meetings: { records: i % 4 === 0 ? 2 : i % 3 === 0 ? 1 : 0, minutes: i % 4 === 0 ? 90 : i % 3 === 0 ? 35 : 0 } });
const commUsageDays = Array.from({ length: 30 }, (_, k) => usageDay(k + 1));
const usageRow = (email, notes, levels, runs, costCollect, costCompact, extra = {}) => ({ userId: email, email, notes, levels, runs,
  lastCollect: { at: T("09:00", "20"), outcome: "ok" }, costUsd: costCollect + costCompact, costCollect, costCompact, limitUsedPct: 0,
  lastCompactAt: T("03:10", "18"), compactBroken: false, openCommitments: 2, meetings: 0, meetingMinutes: 0, ...extra });
const commUsage = {
  month: "2026-10", monthlyLimitUsd: 6, enabledUsers: 12, activeUsers: 7, notes: 4312, costUsd: 18.4,
  cost: { collect: 14.1, compact: 4.3, meetings: 1.84 },
  meetings: { count: 18, minutes: 580, costUsd: 1.84, failed: 2 },
  compaction: { charsIn: 980000, charsOut: 233333, ratio: 4.2, ok: 1204, failed: 3, lastNightAt: T("03:10", "20"), brokenUsers: 1 },
  levels: { day: 3500, week: 500, month: 240, thread: 72, meeting: 18 },
  commitments: { open: 17, closedInMonth: 42, overdue: 5 },
  collect: { outcomes: { ok: 210, busy: 12, rate_limited: 4, source_access: 1, timeout: 0, error: 2 },
    messagesBySource: [{ itemId: "i1", source: "mail", title: "ada@example.com", messages: 3420 },
      { itemId: "i2", source: "vkteams", title: "VK Teams", messages: 890 }] },
  items: [usageRow("ada@example.com", 2104, { day: 1700, week: 260, month: 120, thread: 24, meeting: 6 }, 168, 3.42, 1.1, { limitUsedPct: 75, openCommitments: 6, meetings: 6, meetingMinutes: 240 }),
    usageRow("alan@example.com", 980, { day: 800, week: 120, month: 50, thread: 10, meeting: 3 }, 92, 1.9, 0.6, { limitUsedPct: 42, meetings: 3, meetingMinutes: 120 }),
    usageRow("grace@example.com", 640, { day: 520, week: 80, month: 32, thread: 8, meeting: 1 }, 61, 1.2, 0.4, { limitUsedPct: 27, openCommitments: 1, meetings: 1, meetingMinutes: 45 }),
    usageRow("linus@example.com", 588, { day: 480, week: 40, month: 38, thread: 30, meeting: 0 }, 55, 0.9, 0.3,
      { limitUsedPct: 20, lastCompactAt: null, compactBroken: true, openCommitments: 0 })],
};

function api(url, theme, comm, collectModel, mutedGroups, usage) {
  const p = url.pathname;
  // FTR.NAB.ADM-0001 R8: the collection reads VK Teams — with a group returned to it or with nothing returned
  const vkOn = mutedGroups === "one" || mutedGroups === "none";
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
  if (p === "/api/v1/memories") return { items: memories, nextCursor: null };
  if (p === "/api/v1/space") return space;
  if (p === "/api/v1/space/files") return { items: files, nextCursor: null };
  if (p === "/api/v1/catalog") return { items: catalog };
  if (p === "/api/v1/channels") return { items: me().channels };
  if (p === "/api/v1/comm/state") return comm ? { ...commOn, sources: vkOn ? [vkSource] : [] } : commState;
  if (comm && p === "/api/v1/comm/people") {
    const limit = Number(url.searchParams.get("limit") ?? 0);
    const items = people(url.searchParams.get("q") ?? "", url.searchParams.get("hasEmail") === "true");
    return { items: limit > 0 ? items.slice(0, limit) : items };
  }
  if (comm && p === "/api/v1/comm/topics") return commTags("topic");
  if (comm && p === "/api/v1/comm/meetings") {
    const all = url.searchParams.get("status") === "all";
    return { items: meetings.filter((m) => all || m.status !== "ready" && m.status !== "cancelled") };
  }
  if (comm && /^\/api\/v1\/comm\/meetings\/[^/]+$/.test(p)) return meetingDetail(p.split("/").pop());
  if (comm && p === "/api/v1/comm/graph") return commGraph;
  if (comm && p === "/api/v1/comm/notes") return { items: commNotes, nextCursor: null };
  if (comm && /^\/api\/v1\/comm\/notes\/[^/]+$/.test(p)) return commNote(p.split("/").pop());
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
  // FTR.NAB.CMN-0003 R29 (design §3.10, decision 26): the model of the collection is behind LiteLLM, its thinking is off
  if (p === "/admin/api/v1/settings/comm") return { enabled: true, retentionMonths: 6, retentionDays: 180, model: { connectionId: "mc1", model: "deepseek-v4.1-flash" }, compactModel: null,
    embeddings: null, monthlyLimitUsd: 6, runTimeoutMinutes: 30, batchThreads: null, defaults: { runTimeoutMinutes: 20, batchThreads: 8 },
    thinkingOff: "chat-template", vectorsAvailable: true, semantic: false };
  if (p === "/admin/api/v1/comm/sources") return { items: [], adapters: ["gmail", "mail"] };
  if (p === "/admin/api/v1/comm/usage") return commUsage;
  if (p === "/admin/api/v1/comm/usage/daily") return { days: commUsageDays };
  if (p === "/admin/api/v1/clients") return { items: clients };
  if (p === "/admin/api/v1/audit") return { items: auditRows, nextCursor: null };
  if (p === "/admin/api/v1/model-connections") return { items: collectModel === "deepseek" ? modelConnections.map((c) => ({ ...c, type: "deepseek" })) : modelConnections,
    types: connectionTypes };
  if (p === "/admin/api/v1/personal-models") return { default: { connectionId: "mc1", model: "deepseek-v4.1-flash", thinking: "off" },
    available: [{ connectionId: "mc1", model: "deepseek-v4.1-flash" }, { connectionId: "mc1", model: "GLM-5.3" }] };
  if (p === "/admin/api/v1/catalog") return { items: adminCatalog };
  // FTR.NAB.CHAT-0005: the report of the tab «Usage». A screen may ask for the goal window of
  // TIL-01 (mock-usage=goal) or for the administration log of ACT-16 (mock-usage=events).
  const meta = usage === "goal" ? goalMeta : usageMeta;
  const tiles = usage === "goal" ? goalTiles : usageTiles;
  if (p === "/admin/api/v1/catalog/usage") {
    const group = url.searchParams.get("group");
    // R23: the filter «including withdrawn» is off by default; rows «outside the catalog» have no
    // publication and are always in the answer, as the API of nabu-core returns them
    const kept = url.searchParams.get("includeUnpublished") === "true"
      ? usageRows : usageRows.filter((r) => r.published || r.itemType === "unknown");
    const rows = group ? kept.filter((r) => r.groups.some((g) => g.groupId === group)) : kept;
    return { items: rows, nextCursor: null, meta };
  }
  if (p === "/admin/api/v1/catalog/usage/summary") return { tiles, meta };
  if (p === "/admin/api/v1/catalog/usage/candidates") return { items: usageCandidates, nextCursor: null, meta };
  if (p === "/admin/api/v1/catalog/usage/pins") return usagePins;
  if (p === "/admin/api/v1/admin-log") return { items: usage === "events" ? adminLog : [], nextCursor: null };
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
  if (/^\/api\/v1\/comm\/sources\/[^/]+\/muted-groups$/.test(p)) return { items: [
    { chatSn: "muted-long", name: "Marketing&PR news Citydrive <> Support|CX|Content — очень длинное название заглушённой группы" },
    { chatSn: "muted-alerts", name: "Тестовый чатик с алертами" },
  ] };
  // FTR.NAB.CMN-0003 R14: the prepared tasks; the day digest names a channel the user no longer has
  if (p === "/api/v1/memory-tasks") return { items: [
    { kind: "collect", enabled: false, taskId: null, status: "off", pauseKind: null, nextRunAt: null, lastRun: null,
      settings: { sources: vkOn ? [{ itemId: "vk-1", source: "vkteams" }] : [], interval: "1h", roundTheClock: false, exclusions: { senders: [], folders: [], chats: [] }, includeMuted: mutedGroups === "one" ? ["muted-long"] : [],
        subordinates: { enabled: true, people: [{ id: "p1", email: "anna@example.com", name: "Анна Петрова" }] }, time: "09:00", channel: "web" } },
    { kind: "digest_day", enabled: true, taskId: "t-day", status: "active", pauseKind: null, nextRunAt: T("09:00", "18"), lastRun: null,
      settings: { sources: [], interval: "1h", roundTheClock: false, exclusions: { senders: [], folders: [], chats: [] }, time: "09:00", days: [1, 2, 3, 4, 5], channel: "telegram" } },
    { kind: "digest_week", enabled: true, taskId: "t-week", status: "active", pauseKind: null, nextRunAt: T("09:00", "23"), lastRun: null,
      settings: { sources: [], interval: "1h", roundTheClock: false, exclusions: { senders: [], folders: [], chats: [] }, time: "09:00", weekday: 1, channel: "vkteams" } },
  ] };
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
    // FTR.NAB.MEM-0003 R5: the confirmed proposals of the meeting are marked saved
    if (req.method === "POST" && /^\/api\/v1\/comm\/meetings\/[^/]+\/commitments$/.test(url.pathname)) {
      meetingConfirmed = true;
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(meetingSaved));
    }
    if (req.method !== "GET") { res.writeHead(204); return res.end(); }
    const att = /^\/api\/v1\/attachments\/([^/]+)$/.exec(url.pathname);
    if (att) {
      const f = files_[att[1]];
      if (!f) { res.writeHead(404, { "content-type": "application/json" }); return res.end('{"error":{"code":"not_found","message":"attachment not found"}}'); }
      res.writeHead(200, { "content-type": "application/octet-stream", "x-content-type-options": "nosniff" });
      return res.end(f[1]);
    }
    // FTR.NAB.MEM-0003 R7: the recording of a meeting — a second of silence, but a real sound file, so the player of
    // the browser draws its timeline instead of an empty bar
    if (/^\/api\/v1\/comm\/meetings\/[^/]+\/audio$/.test(url.pathname)) {
      res.writeHead(200, { "content-type": "audio/wav", "accept-ranges": "none" });
      return res.end(WAV);
    }
    if (url.pathname === "/api/v1/space/files/content") {
      res.writeHead(200, { "content-type": "application/octet-stream", "x-content-type-options": "nosniff" });
      return res.end(url.searchParams.get("path") === "notes/план.md" ? "# План\n\n- ревью спецификации\n- **релиз** в пятницу\n" : "");
    }
    if (url.pathname === "/api/v1/me" && cookie("mock-auth") === "0") { res.writeHead(401, { "content-type": "application/json" }); return res.end('{"error":{"code":"unauthenticated","message":"sign in"}}'); }
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(api(url, cookie("mock-theme"), cookie("mock-comm") === "1", cookie("mock-collect-model"), cookie("mock-muted-groups") ?? "", cookie("mock-usage"))));
  }
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
  res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, "0.0.0.0", () => console.log(`mock ${DIST} on ${PORT}`));
