import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { keys } from "../api/queries";
import type { CatalogItem, MyChannel } from "../api/types";
import { errorText } from "../lib/errors";
import { intlLocale } from "../lib/i18n";
import { dateTime } from "../lib/format";
import { Empty, Icon, Modal, useToast } from "@green-on-grey/ui-kit";

const FILTERS = ["all", "connected", "mcp", "skill", "context"] as const;

export function connectionStatus(item: Pick<CatalogItem, "connected" | "accessState" | "mode" | "expiresAt" | "type">) {
  if (!item.connected) return null;
  // a skill or a context has no personal credential to expire or to renew
  if (item.type !== "mcp") return null;
  switch (item.accessState) {
    case "valid":
      return item.expiresAt
        ? { key: "connections.expiresAt", tone: "muted" }
        : { key: "connections.reconnectRequired", tone: "err-t" };
    case "no_expiry":
      return { key: "connections.noExpiry", tone: "muted" };
    case "expired":
      return { key: "connections.expired", tone: "muted" };
    case "reconnect":
      return { key: "connections.reconnectRequired", tone: "err-t" };
    case "none":
      return item.mode === "platform"
        ? { key: "connections.sharedAccess", tone: "muted" }
        : { key: "connections.reconnectRequired", tone: "err-t" };
  }
}

/** The actions of a catalog card (FTR.NAB.CMN-0001 R11, design §3 п. 5): a
 * refused personal access is renewed — the card offers «Reconnect» alone and
 * takes its state from the one footer, so «Reconnect required» is drawn once.
 * «Revoke access» stays for a healthy and an expired connection. */
export function cardActions(item: Pick<CatalogItem, "connected" | "needsReconnect">) {
  const refused = item.connected && item.needsReconnect;
  return {
    state: !refused,
    reconnect: refused,
    revoke: item.connected && !item.needsReconnect,
    connect: !item.connected,
  };
}

/** The action of the connect button (FTR.NAB.CMN-0011 R7): a user has one
 * context, so connecting another one asks to replace the current — the dialog
 * names both contexts and what changes. */
export function connectAction(item: Pick<CatalogItem, "id" | "type">, current: Pick<CatalogItem, "id" | "type"> | null): "connect" | "replace" {
  return item.type === "context" && current?.type === "context" && current.id !== item.id ? "replace" : "connect";
}

/** Connections (R31, design §3.5): the channels of the user and the catalog
 * of skills and MCP with the access mode and the action. */
export function ConnectionsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [tokenFor, setTokenFor] = useState<CatalogItem | null>(null);
  // FTR.NAB.CMN-0011 R7: one context at a time; connecting another one asks to replace it
  const [replaceFor, setReplaceFor] = useState<CatalogItem | null>(null);
  const catalog = useQuery({ queryKey: keys.catalog, queryFn: () => api.get<{ items: CatalogItem[] }>("/api/v1/catalog") });
  const locale = intlLocale(i18n.language);

  // The result of a personal OAuth connection comes back in the query string.
  useEffect(() => {
    const r = params.get("oauth");
    if (!r) return;
    toast({ kind: r === "connected" ? "ok" : "error", title: t(`connections.oauth.${r}`, { defaultValue: t("connections.oauth.failed") }), text: params.get("item") ?? undefined });
    setParams({}, { replace: true });
  }, [params, setParams, t, toast]);

  const connect = useMutation({
    mutationFn: ({ id, token }: { id: string; token?: string }) => api.post<{ connected: boolean; authorizeUrl?: string }>(`/api/v1/catalog/${id}/connect`, token ? { token } : {}),
    onSuccess: (r) => {
      if (r.authorizeUrl) window.location.href = r.authorizeUrl;
      else qc.invalidateQueries({ queryKey: keys.catalog });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const disconnect = useMutation({
    mutationFn: (id: string) => api.del(`/api/v1/catalog/${id}/connect`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.catalog }),
  });

  const items = (catalog.data?.items ?? []).filter((i) =>
    filter === "all" ? true : filter === "connected" ? i.connected : i.type === filter);
  // one action connects an item the first time and again after a refusal
  const all = catalog.data?.items ?? [];
  const currentContext = all.find((i) => i.type === "context" && i.connected) ?? null;
  const connectItem = (it: CatalogItem) => {
    if (connectAction(it, currentContext) === "replace") {
      setReplaceFor(it);
      return;
    }
    if (it.authKind === "token") setTokenFor(it);
    else connect.mutate({ id: it.id });
  };
  const replace = useMutation({
    mutationFn: (id: string) => api.post<{ connected: boolean }>(`/api/v1/catalog/${id}/connect?replace=1`, {}),
    onSuccess: () => {
      setReplaceFor(null);
      qc.invalidateQueries({ queryKey: keys.catalog });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  return (
    <div className="page">
      <h1>{t("connections.title")}</h1>
      <p className="lead">{t("connections.lead")}</p>
      <ChannelsBlock />
      <h3 className="sec">{t("connections.catalog")}</h3>
      <div className="mini-seg" style={{ display: "inline-flex", marginBottom: 14 }}>
        {FILTERS.map((f) => <button key={f} className={filter === f ? "on" : ""} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`connections.filters.${f}`)}</button>)}
      </div>
      {items.length === 0 && !catalog.isLoading && <Empty icon="plug" title={t("connections.empty")} />}
      <div className="cardgrid">
        {items.map((it) => (
          <div className="ccard" key={it.id}>
            <div className="ct"><Icon name={it.type === "mcp" ? "plug" : "spark"} size={16} />{it.title}</div>
            <div className="row" style={{ gap: 6 }}>
              {it.type === "mcp" && it.mode === "personal" && <span className="mode p">{t("connections.personal")}</span>}
              {it.type === "mcp" && it.mode === "platform" && <span className="mode">{it.readOnly ? t("connections.platformRead") : t("connections.platform")}</span>}
              {it.type === "skill" && <span className="mode">{t("connections.skill")}</span>}
              {it.type === "context" && <span className="mode">{t("connections.context")}</span>}
              {it.inDevelopment && <span className="mode dev">{t("connections.inDevelopment")}</span>}
            </div>
            <div className="d">
              {it.description}
              {(it.missingConnections?.length ?? 0) > 0 && (
                <>
                  {" "}{t("connections.missingPrefix")}{" "}
                  {it.missingConnections!.map((c, i) => (
                    <span key={c.name}>
                      {i > 0 ? ", " : ""}
                      <b>{c.name}</b>
                      {c.purpose ? ` — ${c.purpose}` : ""}
                    </span>
                  ))}
                </>
              )}
            </div>
            <CardActions item={it} pending={connect.isPending} onConnect={() => connectItem(it)} onDisconnect={() => disconnect.mutate(it.id)} />
            {it.type === "context" ? (
              <div className="conn-status">
                {[
                  it.syncedAt ? t("connections.syncedAt", { date: dateTime(it.syncedAt, locale) }) : "",
                  currentContext && currentContext.id !== it.id ? t("connections.contextOnly") : "",
                ].filter(Boolean).join(" · ")}
              </div>
            ) : (
              <ConnectionStatus item={it} locale={locale} />
            )}
          </div>
        ))}
      </div>
      {tokenFor && <TokenModal item={tokenFor} onClose={() => setTokenFor(null)} onSave={(token) => { connect.mutate({ id: tokenFor.id, token }); setTokenFor(null); }} />}
      {replaceFor && currentContext && (
        <Modal title={t("connections.replace.title")} onClose={() => setReplaceFor(null)} footer={<>
          <button className="btn ghost" onClick={() => setReplaceFor(null)}>{t("common.cancel")}</button>
          <button className="btn primary" disabled={replace.isPending} onClick={() => replace.mutate(replaceFor.id)}>{t("connections.replace.confirm")}</button>
        </>}>
          <p>{t("connections.replace.text", {
            current: currentContext.title || currentContext.name,
            skills: currentContext.skillCount ?? 0,
            when: currentContext.syncedAt ? dateTime(currentContext.syncedAt, locale) : "—",
            next: replaceFor.title || replaceFor.name,
            nextSkills: replaceFor.skillCount ?? 0,
            nextWhen: replaceFor.syncedAt ? dateTime(replaceFor.syncedAt, locale) : "—",
          })}</p>
          {replace.error && <div className="err-text">{errorText(t, replace.error)}</div>}
        </Modal>
      )}
    </div>
  );
}

/** The row of the actions of a card (FTR.NAB.CMN-0001 R11, design §3 п. 5). */
function CardActions({ item, pending, onConnect, onDisconnect }: {
  item: CatalogItem; pending: boolean; onConnect: () => void; onDisconnect: () => void;
}) {
  const { t } = useTranslation();
  const actions = cardActions(item);
  return (
    <div className="acts">
      {actions.state && (
        <span className={`conn-state small ${item.connected ? "ok-t" : item.status === "unavailable" ? "err-t" : "muted"}`}>
          {item.connected ? t("connections.connected") : t(`connections.status.${item.status}`)}
        </span>
      )}
      {actions.reconnect && (
        <button className="btn sm primary" disabled={pending} onClick={onConnect}>{t("connections.reconnect")}</button>
      )}
      {actions.revoke && (
        <button className="btn sm" onClick={onDisconnect}>{item.mode === "personal" ? t("connections.revoke") : t("connections.disable")}</button>
      )}
      {actions.connect && (
        <button className="btn sm primary" disabled={item.inDevelopment || pending} onClick={onConnect}>{t("connections.connect")}</button>
      )}
    </div>
  );
}

function ConnectionStatus({ item, locale }: { item: CatalogItem; locale: string }) {
  const { t } = useTranslation();
  const status = connectionStatus(item);
  if (!status) return null;
  return <div className={`conn-status small ${status.tone}`}>
    {item.accessState === "valid" && item.expiresAt ? t(status.key, { date: dateTime(item.expiresAt, locale) }) : t(status.key)}
  </div>;
}

function TokenModal({ item, onClose, onSave }: { item: CatalogItem; onClose: () => void; onSave: (token: string) => void }) {
  const { t } = useTranslation();
  const [token, setToken] = useState("");
  return (
    <Modal title={t("connections.tokenTitle", { name: item.title })} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>{t("common.cancel")}</button>
      <button className="btn primary" disabled={token.trim().length < 4} onClick={() => onSave(token.trim())}>
        {item.needsReconnect ? t("connections.reconnect") : t("connections.connect")}
      </button>
    </>}>
      <div className="field">
        <label htmlFor="pat">{t("connections.token")}</label>
        <input id="pat" type="password" autoComplete="off" className="inp" value={token} onChange={(e) => setToken(e.target.value)} />
        <div className="hint">{t("connections.tokenHint")}</div>
      </div>
    </Modal>
  );
}

/** Channels of the user (FTR.NAB.CMN-0002 R12–R13, design §3.6): Telegram is
 * linked with a personal key shown once; VK Teams and mail need no linking. */
function ChannelsBlock() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [key, setKey] = useState<{ key: string; bot: string } | null>(null);
  const channels = useQuery({ queryKey: keys.channels, queryFn: () => api.get<{ items: MyChannel[] }>("/api/v1/channels") });
  const refresh = () => { qc.invalidateQueries({ queryKey: keys.channels }); qc.invalidateQueries({ queryKey: keys.me }); };
  const issue = useMutation({
    mutationFn: () => api.post<{ key: string; bot: string }>("/api/v1/channels/telegram/key"),
    onSuccess: (r) => { setKey(r); refresh(); },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const unlink = useMutation({ mutationFn: () => api.del("/api/v1/channels/telegram/binding"), onSuccess: refresh });
  const items = channels.data?.items ?? [];
  if (items.length === 0) return null;
  const locale = intlLocale(i18n.language);
  return (
    <>
      <h3 className="sec">{t("connections.channels")}</h3>
      <div className="channels">
        {items.map((c) => (
          <div className="ccard" key={c.kind}>
            <div className="ct"><Icon name={c.kind === "telegram" ? "tg" : c.kind === "email" ? "mail" : "msg"} size={16} />{t(`channels.${c.kind}`)}
              {c.address && <span className="small muted mono">{c.address}</span>}</div>
            {!c.available ? (
              <div className="d"><Icon name="lock" size={14} /> {t("connections.channelUnavailable")}</div>
            ) : c.kind === "telegram" ? (
              c.binding ? (
                <>
                  <div className="d">{t("connections.linkedAs", { account: c.binding.account || "—", when: dateTime(c.binding.boundAt, locale) })}</div>
                  <div className="acts"><span className="small ok-t">{t("connections.linked")}</span>
                    <span className="row" style={{ gap: 6 }}>
                      <button className="btn sm" onClick={() => issue.mutate()}>{t("connections.reissueKey")}</button>
                      <button className="btn sm" onClick={() => unlink.mutate()}>{t("connections.unlink")}</button>
                    </span></div>
                </>
              ) : (
                <>
                  <div className="d">{t("connections.keyHint", { bot: c.address ?? "" })}</div>
                  <div className="acts"><span className="small muted">{c.keyIssuedAt ? t("connections.keyIssued", { when: dateTime(c.keyIssuedAt, locale) }) : ""}</span>
                    <button className="btn sm primary" disabled={issue.isPending} onClick={() => issue.mutate()}>
                      <Icon name="key" size={14} />{c.keyIssuedAt ? t("connections.reissueKey") : t("connections.getKey")}
                    </button></div>
                </>
              )
            ) : (
              <>
                <div className="d">{c.kind === "email" ? t("connections.emailHint") : t("connections.vkteamsHint")}</div>
                <div className="acts"><span className="small ok-t">{t("connections.noLinking")}</span><span /></div>
              </>
            )}
          </div>
        ))}
      </div>
      {key && (
        <Modal title={t("connections.keyTitle")} onClose={() => setKey(null)}
          footer={<button className="btn primary" onClick={() => setKey(null)}>{t("common.done")}</button>}>
          <p style={{ marginTop: 0 }}>{t("connections.keyText", { bot: key.bot || "Telegram" })}</p>
          <div className="keybox" data-testid="tg-key">{key.key}</div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn sm" onClick={() => { void navigator.clipboard?.writeText(key.key); toast({ kind: "ok", title: t("connections.copied") }); }}>
              <Icon name="copy" size={14} />{t("connections.copy")}
            </button>
            {key.bot && <a className="btn sm ghost" href={`https://t.me/${key.bot.replace(/^@/, "")}`} target="_blank" rel="noreferrer">{t("connections.openBot")}</a>}
          </div>
          <div className="hintbox warn" style={{ marginTop: 12 }}><Icon name="alert" /><span>{t("connections.keyOnce")}</span></div>
        </Modal>
      )}
    </>
  );
}
