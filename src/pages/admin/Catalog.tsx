import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, ApiError, request } from "../../api/client";
import type { AdminCatalogItem } from "../../api/types";
import { errorText } from "../../lib/errors";
import { dateTime } from "../../lib/format";
import { intlLocale } from "../../lib/i18n";
import { Icon, Modal, Switch, useToast } from "@green-on-grey/ui-kit";
import { ToolsBlock, type ToolsValue } from "./CatalogTools";
import { CatalogTabs, CatalogUsage } from "./CatalogUsage";
import type { CatalogTab } from "./catalogUsage";
import { actionResult, allowedCount, allowedOf, bytesToMb, DEFAULT_FILE_MAX_BYTES, DEFAULT_RESULT_MAX_BYTES, mbToBytes, readOnlyPreset, type ToolChoice } from "./catalogTools";

/** The section «Catalog» of the administration (FTR.NAB.CMN-0001 R34): its items and,
 * since FTR.NAB.CHAT-0005 R1, the tab «Usage» beside them (design §3.1). */
export function CatalogAdmin() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<CatalogTab>("items");
  return (
    <>
      <h2 style={{ margin: 0 }}>{t("admin.catalog.title")}</h2>
      <CatalogTabs value={tab} onChange={setTab} />
      <div style={{ marginTop: 16 }}>{tab === "items" ? <ItemsAdmin /> : <CatalogUsage />}</div>
    </>
  );
}

/** The catalog of skills and MCP (R11–R14, design §3.11): source (URL, upload,
 * git), access mode, publication, check of MCP servers; items in development are marked.
 * The tools the agent sees and the file arguments — FTR.NAB.CMN-0006 design §3. */
function ItemsAdmin() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<AdminCatalogItem | "mcp" | "skill" | "context" | null>(null);
  const [deleting, setDeleting] = useState<AdminCatalogItem | null>(null);
  const list = useQuery({ queryKey: ["admin", "catalog"], queryFn: () => api.get<{ items: AdminCatalogItem[] }>("/admin/api/v1/catalog") });
  const inv = () => qc.invalidateQueries({ queryKey: ["admin", "catalog"] });
  // the row shows the check going on, the toast its result (design §11)
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "check" | "sync" }) => api.post<AdminCatalogItem>(`/admin/api/v1/catalog/${id}/${action}`),
    onSuccess: (it) => { inv(); toast(actionResult(t, it)); },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const running = (id: string) => act.isPending && act.variables?.id === id;
  const publish = useMutation({
    mutationFn: ({ id, published }: { id: string; published: boolean }) => api.patch(`/admin/api/v1/catalog/${id}`, { published }),
    onSuccess: inv,
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  // FTR.NAB.CMN-0001 R11, design §11: an item that is no longer needed leaves the catalog with its connections
  // and grants; the deletion waits for the confirmation of the item by name.
  const remove = useMutation({
    mutationFn: (it: AdminCatalogItem) => api.del(`/admin/api/v1/catalog/${it.id}`),
    onSuccess: (_r, it) => {
      setDeleting(null);
      setEditing(null);
      inv();
      toast({ kind: "ok", title: t("admin.catalog.deleted", { name: itemLabel(it) }) });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  // a duplicate name names an item that may have been created after the list was read: the list is read again
  // before the form opens it (FTR.NAB.CMN-0001 R11, design §11)
  const openExisting = async (id: string) => {
    const items = list.data?.items ?? (await list.refetch()).data?.items ?? [];
    const it = items.find((x) => x.id === id);
    if (it) setEditing(it);
  };
  return (
    <>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn sm" onClick={() => setEditing("skill")}><Icon name="plus" size={15} />{t("admin.catalog.addSkill")}</button>
          <button className="btn sm" onClick={() => setEditing("mcp")}><Icon name="plus" size={15} />{t("admin.catalog.addMcp")}</button>
          <button className="btn sm" onClick={() => setEditing("context")}><Icon name="plus" size={15} />{t("admin.catalog.addContext")}</button>
        </div>
      </div>
      <div style={{ overflowX: "auto", marginTop: 14 }}>
        <table className="t">
          <thead><tr><th>{t("admin.catalog.item")}</th><th>{t("admin.catalog.source")}</th><th>{t("admin.catalog.mode")}</th><th>{t("admin.catalog.state")}</th><th>{t("admin.catalog.published")}</th><th /></tr></thead>
          <tbody>
            {list.data?.items.map((it) => (
              <tr key={it.id}>
                <td><b>{it.title || it.name}</b> <span className="mono small muted">{it.name}</span>
                  <div className="small muted">{it.type === "skill" ? t("admin.catalog.skills", { count: it.skills.length })
                    : it.type === "context" ? t("admin.catalog.contextLine", { skills: it.skills.length, mb: ((it.context?.sizeBytes ?? 0) / 1048576).toFixed(1), files: it.context?.files ?? 0, date: it.syncedAt ? dateTime(it.syncedAt, intlLocale(i18n.language)) : "—" })
                    : toolsLabel(t, it)}</div></td>
                <td className="small">{it.source.kind === "url" ? <span className="mono">{it.source.url}</span>
                  : it.source.kind === "git" ? <span className="mono">{it.source.path ? `${it.source.repo}/${it.source.path}@${it.source.ref || "main"}` : `${it.source.repo}@${it.source.ref || "main"}`}</span>
                  : t("admin.catalog.upload")}</td>
                <td>{it.type === "mcp" ? (it.mode === "personal" ? <span className="mode p">{t("connections.personal")}</span>
                  : <span className="mode">{it.readOnly ? t("connections.platformRead") : t("connections.platform")}</span>)
                  : <span className="mode">{it.type === "context" ? t("connections.context") : t("connections.skill")}</span>}</td>
                <td><span className={`cat-status ${it.status === "ok" ? "ok" : it.status === "error" ? "review" : "draft"}`} title={it.statusReason ?? ""}>{it.type === "context"
                    ? t(`admin.catalog.contextStates.${it.status ?? "none"}`, { defaultValue: it.status ?? "" })
                    : t(`admin.catalog.states.${it.status ?? "unchecked"}`, { defaultValue: it.status ?? "" })}</span>
                  {(it.newTools?.length ?? 0) > 0 && <span className="ctools-dot" title={t("admin.catalog.newTools")} aria-label={t("admin.catalog.newTools")} />}</td>
                <td><Switch on={it.published} onChange={(v) => publish.mutate({ id: it.id, published: v })} /></td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {it.type === "mcp" && <ActButton busy={running(it.id)} label={t("admin.catalog.check")} busyLabel={t("admin.catalog.checking")} onClick={() => act.mutate({ id: it.id, action: "check" })} />}
                  {(it.type === "skill" || it.type === "context") && it.source.kind === "git" && <ActButton busy={running(it.id)} label={t("admin.catalog.sync")} busyLabel={t("admin.catalog.syncing")} onClick={() => act.mutate({ id: it.id, action: "sync" })} />}{" "}
                  <button className="btn ghost sm" onClick={() => setEditing(it)}>{t("common.edit")}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <EditItem key={typeof editing === "string" ? editing : editing.id} item={typeof editing === "string" ? null : editing}
        type={typeof editing === "string" ? editing : editing.type} onClose={() => setEditing(null)}
        onDelete={(it) => setDeleting(it)} onExisting={(id) => { void openExisting(id); }} />}
      {deleting && (
        <Modal title={t("admin.catalog.deleteTitle", { name: itemLabel(deleting) })} onClose={() => setDeleting(null)} footer={<>
          <button className="btn ghost" onClick={() => setDeleting(null)}>{t("common.cancel")}</button>
          <button className="btn danger" disabled={remove.isPending} onClick={() => remove.mutate(deleting)}>{t("common.delete")}</button>
        </>}>
          <p style={{ marginTop: 0 }}>{t("admin.catalog.deleteText", { name: itemLabel(deleting) })}</p>
          <p className="small muted" style={{ marginBottom: 0 }}>{t("admin.catalog.deleteWarning")}</p>
          {remove.error && <div className="err-text">{errorText(t, remove.error)}</div>}
        </Modal>
      )}
    </>
  );
}

/** «Check» or «Synchronize» of a row: a spinner and «Checking…» while the request goes. */
function ActButton({ busy, label, busyLabel, onClick }: { busy: boolean; label: string; busyLabel: string; onClick: () => void }) {
  return (
    <button className="btn sm" disabled={busy} aria-busy={busy} onClick={onClick}>
      {busy ? <><span className="spin" aria-hidden="true" />{busyLabel}</> : label}
    </button>
  );
}

/** The name the administrator reads: the title, else the name of the item. */
function itemLabel(it: AdminCatalogItem): string {
  return it.title || it.name;
}

/** "5 of 12 tools", or "12 tools" when the agent sees all of them (UI-05). */
function toolsLabel(t: (k: string, o?: Record<string, unknown>) => string, it: AdminCatalogItem): string {
  const seen = allowedCount(it.tools, it.allowedTools, it.readOnly);
  if (seen === it.tools.length) return t("admin.catalog.tools", { count: it.tools.length });
  return t("admin.catalog.toolsOf", { allowed: seen, count: it.tools.length });
}

function initialChoice(item: AdminCatalogItem | null): ToolChoice {
  if (!item) return { allowed: [], fileArgs: [], resultArgs: [], spaceOnly: [] };
  const allowed = item.allowedTools ?? (item.readOnly ? readOnlyPreset(item.tools) : item.tools.map((tl) => tl.name));
  return { allowed, fileArgs: item.fileArgs ?? [], resultArgs: item.resultArgs ?? [], spaceOnly: item.spaceOnlyTools ?? [] };
}

function EditItem({ item: initial, type, onClose, onDelete, onExisting }: { item: AdminCatalogItem | null; type: "mcp" | "skill" | "context"; onClose: () => void;
  onDelete: (it: AdminCatalogItem) => void; onExisting: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  // the item as the server last returned it: "Save and check" and "Check" refresh it in the form
  const [item, setItem] = useState<AdminCatalogItem | null>(initial);
  const [tools, setTools] = useState<ToolsValue>(() => ({ choice: initialChoice(initial), readOnly: initial?.readOnly ?? true,
    fileMax: bytesToMb(initial?.fileMaxBytes ?? DEFAULT_FILE_MAX_BYTES), resultMax: bytesToMb(initial?.resultMaxBytes || DEFAULT_RESULT_MAX_BYTES) }));
  const { choice } = tools;
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(item?.name ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [srcKind, setSrcKind] = useState(item?.source.kind ?? (type === "mcp" ? "url" : "git"));
  const [url, setUrl] = useState(item?.source.url ?? "");
  const [repo, setRepo] = useState(item?.source.repo ?? "");
  const [path, setPath] = useState(item?.source.path ?? (type === "skill" ? "agent/skills" : ""));
  const [ref, setRef] = useState(item?.source.ref ?? "main");
  // FTR.NAB.CMN-0011 design §3.5: the layout of the repository and what not to deliver
  const [skillsPath, setSkillsPath] = useState(item?.context?.skillsPath ?? "skills");
  const [instructionsPath, setInstructionsPath] = useState(item?.context?.instructionsPath ?? "AGENTS.md");
  const [exclude, setExclude] = useState((item?.context?.exclude ?? []).join("\n"));
  const [mode, setMode] = useState<"personal" | "platform">(item?.mode ?? "personal");
  // FTR.NAB.ADM-0001 design §3.1: OAuth MCP is the first way, and the default of a new item
  const [authKind, setAuthKind] = useState(item?.personalAuth?.kind ?? "mcp_oauth");
  const [authorizeUrl, setAuthorizeUrl] = useState(item?.personalAuth?.authorizeUrl ?? "");
  const [tokenUrl, setTokenUrl] = useState(item?.personalAuth?.tokenUrl ?? "");
  const [clientId, setClientId] = useState(item?.personalAuth?.clientId ?? "");
  const [clientSecret, setClientSecret] = useState("");
  const [scopes, setScopes] = useState(item?.personalAuth?.scopes?.join(" ") ?? "");
  const [audience, setAudience] = useState(item?.personalAuth?.audience ?? "");
  const [headers, setHeaders] = useState<{ k: string; v: string }[]>(Object.keys(item?.platformAuth ?? {}).map((k) => ({ k, v: "" })));
  const [exposure, setExposure] = useState(item?.exposure ?? "deferred");
  const fileMaxBytes = mbToBytes(tools.fileMax);
  const resultMaxBytes = mbToBytes(tools.resultMax, DEFAULT_RESULT_MAX_BYTES);
  const toSave = async () => {
      const body: Record<string, unknown> = { type, name, title, description,
        source: srcKind === "url" ? { kind: "url", url } : srcKind === "git" ? { kind: "git", repo, path, ref } : { kind: "upload" } };
      if (type === "context") {
        body.source = { kind: "git", repo, ref };
        body.context = { skillsPath, instructionsPath,
          exclude: exclude.split(/[\n,]/).map((x) => x.trim()).filter(Boolean) };
      }
      if (type === "mcp") {
        Object.assign(body, { mode, exposure });
        if (item && item.tools.length > 0) {
          Object.assign(body, { allowedTools: allowedOf(item.tools, choice.allowed), fileArgs: choice.fileArgs, resultArgs: choice.resultArgs,
            spaceOnlyTools: choice.spaceOnly });
          if (choice.fileArgs.length > 0 && fileMaxBytes !== null) body.fileMaxBytes = fileMaxBytes;
          if (choice.resultArgs.length > 0 && resultMaxBytes !== null) body.resultMaxBytes = resultMaxBytes;
        } else {
          body.readOnly = tools.readOnly;
        }
        if (mode === "personal") body.personalAuth = authKind === "mcp_oauth" ? { kind: authKind }
          : { kind: authKind, authorizeUrl, tokenUrl, clientId, clientSecret, scopes: scopes.split(/\s+/).filter(Boolean), audience };
        else body.platformAuth = Object.fromEntries(headers.filter((h) => h.k.trim()).map((h) => [h.k.trim(), h.v]));
      }
      const saved = item ? await api.patch<AdminCatalogItem>(`/admin/api/v1/catalog/${item.id}`, body)
        : await api.post<AdminCatalogItem>("/admin/api/v1/catalog", body);
      // the item exists from now on: a retry of "Save and check" after a failed check updates it instead of
      // creating a second one (FTR.NAB.CMN-0001 R11, design §11; the 409 name_taken of a duplicate told the
      // administrator "exists" about the item created by the very same form)
      if (!item) setItem(saved);
      const f = fileRef.current?.files?.[0];
      if (f && srcKind === "upload") await request("POST", `/admin/api/v1/catalog/${saved.id}/upload`, f);
      return saved;
  };
  // the save registers a client when there is none yet or the address changed (FTR.NAB.ADM-0001 tech §3.1)
  const registers = type === "mcp" && mode === "personal" && authKind === "mcp_oauth"
    && (item?.personalAuth?.kind !== "mcp_oauth" || !item.personalAuth.clientId || item.source.url !== url);
  // a duplicate name is the item that is already there (a retry of the form of a create): the form opens it
  // instead of a second create (FTR.NAB.CMN-0001 R11, design §11)
  const openExisting = (e: Error) => {
    if (e instanceof ApiError && e.code === "name_taken" && typeof e.details.id === "string") {
      onExisting(String(e.details.id));
    }
  };
  const save = useMutation({
    mutationFn: toSave,
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["admin", "catalog"] });
      // a failed discovery keeps the form open with its reason (FTR.NAB.ADM-0001 design §3.1)
      if (saved.personalAuth?.error) {
        setItem(saved);
        setTools((v) => ({ ...v, choice: initialChoice(saved), readOnly: saved.readOnly }));
      } else onClose();
    },
    onError: openExisting,
  });
  // "Check" and "Save and check" keep the form open with the tools of the check
  const check = useMutation({
    mutationFn: async (first: boolean) => {
      const saved = first || !item ? await toSave() : item;
      return api.post<AdminCatalogItem>(`/admin/api/v1/catalog/${saved.id}/check`);
    },
    onSuccess: (checked) => {
      qc.invalidateQueries({ queryKey: ["admin", "catalog"] });
      setItem(checked);
      setTools((v) => ({ ...v, choice: initialChoice(checked), readOnly: checked.readOnly }));
    },
    onError: openExisting,
  });
  return (
    <Modal wide title={item ? item.title || item.name : type === "mcp" ? t("admin.catalog.addMcp") : type === "context" ? t("admin.catalog.addContext") : t("admin.catalog.addSkill")} onClose={onClose} footer={<>
      {item && <button className="btn danger" onClick={() => onDelete(item)}>{t("common.delete")}</button>}
      <button className="btn ghost" onClick={onClose}>{t("common.cancel")}</button>
      <button className="btn primary" disabled={!name || save.isPending || (choice.fileArgs.length > 0 && fileMaxBytes === null)
        || (choice.resultArgs.length > 0 && resultMaxBytes === null)} onClick={() => save.mutate()}>
        {save.isPending && registers ? t("admin.catalog.mcpOAuth.saving") : t("common.save")}</button>
    </>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="ci-name">{t("admin.catalog.name")}</label><input id="ci-name" className="inp mono" disabled={!!item} value={name} onChange={(e) => setName(e.target.value)} placeholder="jira" /></div>
        <div className="field"><label htmlFor="ci-title">{t("admin.catalog.titleField")}</label><input id="ci-title" className="inp" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Jira" /></div>
      </div>
      <div className="field"><label htmlFor="ci-desc">{t("admin.catalog.description")}</label><textarea id="ci-desc" className="inp" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      {type === "mcp" ? (
        <div className="field"><label htmlFor="ci-url">URL</label><input id="ci-url" className="inp mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://mcp.company.ru/jira" /></div>
      ) : type === "context" ? (
        <>
          <div className="field"><label htmlFor="ci-repo">{t("admin.catalog.repo")}</label>
            <input id="ci-repo" className="inp mono" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo" />
            <div className="hint">{t("admin.catalog.repoHint")}</div></div>
          <div className="form-grid">
            <div className="field"><label htmlFor="ci-ref">{t("admin.catalog.ref")}</label><input id="ci-ref" className="inp mono" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
            <div className="field"><label htmlFor="ci-card">{t("admin.catalog.contextCard")}</label>
              <input id="ci-card" className="inp mono" value={instructionsPath} onChange={(e) => setInstructionsPath(e.target.value)} />
              <div className="hint">{t("admin.catalog.contextCardHint")}</div></div>
          </div>
          <div className="field"><label htmlFor="ci-skills">{t("admin.catalog.contextSkills")}</label>
            <input id="ci-skills" className="inp mono" value={skillsPath} onChange={(e) => setSkillsPath(e.target.value)} />
            <div className="hint">{t("admin.catalog.contextSkillsHint")}</div></div>
          <div className="field"><label htmlFor="ci-exclude">{t("admin.catalog.contextExclude")}</label>
            <textarea id="ci-exclude" className="inp mono" rows={5} value={exclude} onChange={(e) => setExclude(e.target.value)} />
            <div className="hint">{t("admin.catalog.contextExcludeHint")}</div></div>
          {item && (
            <div className="field"><label>{t("admin.catalog.contextSync")}</label>
              <div className="small">
                <span className={`cat-status ${item.status === "ok" ? "ok" : item.status === "error" ? "review" : "draft"}`} title={item.statusReason ?? ""}>
                  {t(`admin.catalog.contextStates.${item.status ?? "none"}`, { defaultValue: item.status ?? "" })}
                </span>
                {item.statusReason && <div className="err-text">{item.statusReason}</div>}
                <div className="muted" style={{ marginTop: 6 }}>{t("admin.catalog.contextLine", {
                  skills: item.skills.length,
                  mb: ((item.context?.sizeBytes ?? 0) / 1048576).toFixed(1),
                  files: item.context?.files ?? 0,
                  date: item.syncedAt ? dateTime(item.syncedAt, intlLocale(i18n.language)) : "—",
                })}</div>
                {item.skills.length > 0 && <div className="chips" style={{ marginTop: 6 }}>{item.skills.map((n) => <span className="chip" key={n}>{n}</span>)}</div>}
                {(item.context?.exclude?.length ?? 0) > 0 && <div className="muted" style={{ marginTop: 6 }}>{item.context!.exclude.join(", ")}</div>}
              </div></div>
          )}
          {item?.context?.connections && item.context.connections.length > 0 && (
            <div className="field"><label>{t("admin.catalog.contextConnections")}</label>
              <div className="chips">{item.context.connections.map((c) => (
                <span className="chip" key={c.name}>{c.name}{c.required ? "" : " ·"}</span>
              ))}</div></div>
          )}
          {exclude.trim() === "" && (
            <div className="llmerr amber">{t("admin.catalog.contextExcludeWarning")}</div>
          )}
        </>
      ) : (
        <>
          <div className="field"><label>{t("admin.catalog.source")}</label>
            <div className="mini-seg" style={{ display: "inline-flex" }}>
              {["git", "upload"].map((k) => <button key={k} className={srcKind === k ? "on" : ""} onClick={() => setSrcKind(k)}>{t(`admin.catalog.sources.${k}`)}</button>)}
            </div>
          </div>
          {srcKind === "git" ? (
            <div className="form-grid">
              <div className="field"><label htmlFor="ci-repo">{t("admin.catalog.repo")}</label>
                <input id="ci-repo" className="inp mono" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo" />
                <div className="hint">{t("admin.catalog.repoHint")}</div></div>
              <div className="field"><label htmlFor="ci-path">{t("admin.catalog.path")}</label><input id="ci-path" className="inp mono" value={path} onChange={(e) => setPath(e.target.value)} /></div>
              <div className="field"><label htmlFor="ci-ref">{t("admin.catalog.ref")}</label><input id="ci-ref" className="inp mono" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
            </div>
          ) : (
            <div className="field"><label htmlFor="ci-file">{t("admin.catalog.bundle")}</label><input id="ci-file" ref={fileRef} type="file" accept=".tar.gz,.tgz,application/gzip" /></div>
          )}
          {item?.hookUrl && <div className="webhook">{t("admin.catalog.hook")}: {item.hookUrl}{"\n"}secret: {item.hookSecret}</div>}
        </>
      )}
      {type === "mcp" && (
        <>
          <div className="field"><label>{t("admin.catalog.mode")}</label>
            <div className="mini-seg" style={{ display: "inline-flex" }}>
              {(["personal", "platform"] as const).map((m) => <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{t(`connections.${m}`)}</button>)}
            </div>
            <div className="hint">{t(`admin.catalog.modeHint.${mode}`)}</div>
          </div>
          {mode === "personal" ? (
            <>
              <div className="field"><label>{t("admin.catalog.authKind")}</label>
                <div className="mini-seg" style={{ display: "inline-flex" }}>
                  {["mcp_oauth", "oauth", "token", "delegation"].map((k) => <button key={k} className={authKind === k ? "on" : ""} onClick={() => { setAuthKind(k); if (!item && k === "delegation") setTools((v) => ({ ...v, readOnly: false })); }}>{t(`admin.catalog.auth.${k}`)}</button>)}
                </div>
              </div>
              {authKind === "oauth" && (
                <div className="form-grid">
                  <div className="field"><label htmlFor="o-a">Authorize URL</label><input id="o-a" className="inp mono" value={authorizeUrl} onChange={(e) => setAuthorizeUrl(e.target.value)} /></div>
                  <div className="field"><label htmlFor="o-t">Token URL</label><input id="o-t" className="inp mono" value={tokenUrl} onChange={(e) => setTokenUrl(e.target.value)} /></div>
                  <div className="field"><label htmlFor="o-c">Client ID</label><input id="o-c" className="inp mono" value={clientId} onChange={(e) => setClientId(e.target.value)} /></div>
                  <div className="field"><label htmlFor="o-s">Client secret</label><input id="o-s" type="password" autoComplete="off" className="inp" value={clientSecret} placeholder={item?.personalAuth?.hasSecret ? "••••••" : ""} onChange={(e) => setClientSecret(e.target.value)} /></div>
                  <div className="field"><label htmlFor="o-sc">Scopes</label><input id="o-sc" className="inp mono" value={scopes} onChange={(e) => setScopes(e.target.value)} /></div>
                </div>
              )}
              {authKind === "mcp_oauth" && (
                <MCPOAuthBlock item={item?.personalAuth?.kind === "mcp_oauth" ? item : null} onChanged={setItem} onManual={() => {
                  // what the discovery found stays in the fields of the manual kind
                  const pa = item?.personalAuth;
                  if (pa?.authorizeUrl) setAuthorizeUrl(pa.authorizeUrl);
                  if (pa?.tokenUrl) setTokenUrl(pa.tokenUrl);
                  setAuthKind("oauth");
                }} />
              )}
              {authKind === "delegation" && (
                <div className="field"><label htmlFor="o-aud">{t("admin.catalog.audience")}</label><input id="o-aud" className="inp mono" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="product" />
                  <div className="hint">{t("admin.catalog.delegationHint")}</div></div>
              )}
              {item?.callbackUrl && <div className="webhook">{t("admin.catalog.callback")}: {item.callbackUrl}</div>}
            </>
          ) : (
            <div className="field"><label>{t("admin.catalog.headers")}</label>
              {headers.map((h, i) => (
                <div key={i} className="form-grid" style={{ marginBottom: 6 }}>
                  <input className="inp mono" value={h.k} placeholder="Authorization" onChange={(e) => setHeaders(headers.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} />
                  <input className="inp" type="password" autoComplete="off" value={h.v} placeholder={item?.platformAuth[h.k] ?? ""} onChange={(e) => setHeaders(headers.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} />
                </div>
              ))}
              <button className="btn ghost sm" onClick={() => setHeaders([...headers, { k: "", v: "" }])}><Icon name="plus" size={14} />{t("admin.catalog.addHeader")}</button>
            </div>
          )}
          <ToolsBlock item={item} value={tools} onChange={setTools} saveError={save.error}
            check={{ run: () => check.mutate(false), saveAndRun: () => check.mutate(true), pending: check.isPending, error: check.error }} />
          <div className="field"><label>{t("admin.catalog.exposure")}</label>
            <div className="mini-seg" style={{ display: "inline-flex" }}>
              {["deferred", "direct"].map((k) => <button key={k} className={exposure === k ? "on" : ""} onClick={() => setExposure(k)}>{t(`admin.catalog.exposures.${k}`)}</button>)}
            </div>
          </div>
        </>
      )}
      {save.error && <div className="err-text">{errorText(t, save.error)}</div>}
    </Modal>
  );
}

/** OAuth MCP of an item (FTR.NAB.ADM-0001 R1, R3, design §3.1): what the
 * discovery found, why it failed, and the registration again. */
function MCPOAuthBlock({ item, onManual, onChanged }: { item: AdminCatalogItem | null; onManual: () => void; onChanged: (it: AdminCatalogItem) => void }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const pa = item?.personalAuth;
  const again = useMutation({
    mutationFn: () => api.post<{ clientId: string; registeredAt: string; disconnectedUsers: number }>(`/admin/api/v1/catalog/${item?.id}/oauth/register`),
    onSuccess: (r) => {
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ["admin", "catalog"] });
      if (item && pa) onChanged({ ...item, personalAuth: { ...pa, clientId: r.clientId, registeredAt: r.registeredAt, error: undefined } });
      toast({ kind: "ok", title: t("admin.catalog.mcpOAuth.done") });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  return (
    <div className="field">
      <div className="hint">{t("admin.catalog.mcpOAuth.hint")}</div>
      {pa?.error ? (
        <div className="err-text">{errorOf(t, pa.error)}{" "}
          <button type="button" className="btn ghost sm" onClick={onManual}>{t("admin.catalog.mcpOAuth.manual")}</button></div>
      ) : pa?.clientId ? (
        <>
          <div className="webhook">{t("admin.catalog.mcpOAuth.issuer")}: {pa.issuer}{"\n"}{t("admin.catalog.mcpOAuth.client")}: {pa.clientId}
            {pa.registeredAt ? " · " + t("admin.catalog.mcpOAuth.registered", { date: dateTime(pa.registeredAt, i18n.language) }) : ""}</div>
          {confirm ? (
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="small">{t("admin.catalog.mcpOAuth.confirm")}</span>
              <button type="button" className="btn sm danger" disabled={again.isPending} onClick={() => again.mutate()}>{t("admin.catalog.mcpOAuth.reregister")}</button>
              <button type="button" className="btn ghost sm" onClick={() => setConfirm(false)}>{t("common.cancel")}</button>
            </div>
          ) : (
            <button type="button" className="linkish underlink" onClick={() => setConfirm(true)}>{t("admin.catalog.mcpOAuth.reregister")}</button>
          )}
        </>
      ) : (
        <div className="small muted">{t("admin.catalog.mcpOAuth.pending")}</div>
      )}
    </div>
  );
}

/** The reason of a failed discovery: the text of its code with the detail of the server, or the detail alone. */
function errorOf(t: (k: string, o?: Record<string, unknown>) => string, e: { code: string; detail: string }): string {
  const text = t(`errors.${e.code}`, { defaultValue: "" });
  if (!text) return e.detail || e.code;
  return e.detail ? `${text} (${e.detail})` : text;
}
