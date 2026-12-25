import { useEffect, useState, type ComponentType } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Empty, Loading } from "@green-on-grey/ui-kit";
import { getInstance, loadRemote, registerRemotes } from "@module-federation/enhanced/runtime";
import kitManifest from "@green-on-grey/ui-kit/manifest.json";
import { api } from "../api/client";
import { apiUrl } from "../api/base";
import { csrfToken } from "../api/client";
import type { AdminPlugin, PluginInfo } from "../api/types";
import { useSession } from "../app/session";
import { errorText } from "../lib/errors";

/** The context the host passes to a plugin UI module (FTR.NAB.PLG-0001 tech §6). */
export interface PluginHostContext {
  pluginId: string;
  basePath: string;
  admin: boolean;
  locale: string;
  theme: string;
  user: { id: string; email: string; name: string; isAdmin: boolean };
  navigate: (path: string) => void;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

export type PluginComponent = ComponentType<PluginHostContext>;

interface PluginModule {
  default?: PluginComponent;
  routes?: PluginComponent;
  component?: PluginComponent;
}

/** A remote name of Module Federation for a plugin id: DNS label to a JS identifier. */
export function pluginRemoteName(pluginId: string): string {
  return `nabu_plugin_${pluginId.replace(/[^a-zA-Z0-9_]/g, "_")}`;
}

/** A remote name unique to one UI revision: MF runtime must not reuse an old
 * module after a plugin update in the same browser session. */
function pluginRevisionRemoteName(pluginId: string, version?: string, revision?: string, attempt = 0): string {
  const tag = [version || "dev", revision || "0", String(attempt)].join("_").replace(/[^a-zA-Z0-9_]/g, "_");
  return `${pluginRemoteName(pluginId)}__${tag}`;
}

function pluginEntryUrl(entry: string, version?: string, revision?: string, attempt = 0): URL {
  const url = new URL(entry, window.location.origin);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("plugin UI entry must be http(s)");
  url.searchParams.set("v", version || "dev");
  if (revision) url.searchParams.set("r", revision);
  if (attempt > 0) url.searchParams.set("retry", String(attempt));
  return url;
}

async function loadRemoteModule<T>(pluginId: string, entry: string, version: string | undefined, revision: string | undefined, expose: string): Promise<T> {
  const remote = pluginRevisionRemoteName(pluginId, version, revision);
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const url = pluginEntryUrl(entry, version, revision, attempt);
    const name = attempt === 0 ? remote : pluginRevisionRemoteName(pluginId, version, revision, attempt);
    try {
      registerRemotes([{ name, type: "module", entry: url.href } as never], { force: true });
      const mod = await loadRemote<T>(`${name}/${expose}`);
      if (mod) return mod;
      lastError = new Error("plugin remote returned no module");
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** A plugin declares the minimum ui-kit it was built against (FTR.NAB.PLG-0001 R9).
 * Inside one major the host may be newer than the plugin: minor versions only add
 * to the contract. A plugin that needs a newer minor than the host is incompatible. */
export function compatibleUIKit(required: string | undefined, host = kitManifest.version): boolean {
  if (!required) return true;
  const parse = (v: string): [number, number] | null => {
    const m = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(v.trim());
    return m ? [Number(m[1]), Number(m[2])] : null;
  };
  const a = parse(required);
  const b = parse(host);
  if (!a || !b) return false;
  return a[0] === b[0] && b[1] >= a[1];
}

async function waitForFederationRuntime(timeoutMs = 5000) {
  const started = Date.now();
  while (!getInstance()) {
    if (Date.now() - started > timeoutMs) throw new Error("Module Federation runtime is not initialized");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/** Loads the Module Federation remote declared by the plugin manifest. The remote
 * exposes "./routes"; React, Router, Query, i18next and @green-on-grey/ui-kit are
 * singletons provided by the host (FTR.NAB.PLG-0001 R9). */
export async function loadPluginComponent(pluginId: string, entry: string, requiredUIKit?: string, version?: string, revision?: string): Promise<PluginComponent> {
  if (!entry) throw new Error("plugin has no UI entry");
  if (!compatibleUIKit(requiredUIKit)) {
    throw new Error(`plugin requires ui-kit ${requiredUIKit}, host has ui-kit ${kitManifest.version}`);
  }
  pluginEntryUrl(entry, version, revision);
  await waitForFederationRuntime();
  const mod = await loadRemoteModule<PluginModule>(pluginId, entry, version, revision, "routes");
  if (!mod) throw new Error("plugin remote did not expose ./routes");
  const c = mod.default ?? mod.routes ?? mod.component;
  if (!c) throw new Error("the exposed routes module has no component");
  return c;
}

/** Loads a plugin chat card renderer exported by the UI module (FTR.NAB.DSH-0002 R4). */
export async function loadPluginCard(pluginId: string, entry: string, exportName: string, requiredUIKit?: string, version?: string, revision?: string): Promise<ComponentType<Record<string, unknown>>> {
  if (!entry) throw new Error("plugin has no UI entry");
  if (!compatibleUIKit(requiredUIKit)) throw new Error(`plugin requires ui-kit ${requiredUIKit}, host has ui-kit ${kitManifest.version}`);
  pluginEntryUrl(entry, version, revision);
  await waitForFederationRuntime();
  const mod = await loadRemoteModule<{ default?: ComponentType<Record<string, unknown>> }>(pluginId, entry, version, revision, exportName.replace(/^\.\//, ""));
  if (!mod?.default) throw new Error("plugin card renderer has no component");
  return mod.default;
}

export async function pluginApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (method !== "GET" && method !== "HEAD") headers.set("X-CSRF-Token", csrfToken());
  return fetch(apiUrl(path), { ...init, method, headers, credentials: "include" });
}

function usePluginComponent(pluginId: string | undefined, entry: string | undefined, requiredUIKit: string | undefined, version?: string, revision?: string, retry = 0) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; Component: PluginComponent | null }>({
    loading: Boolean(entry), error: null, Component: null,
  });
  useEffect(() => {
    let alive = true;
    if (!pluginId || !entry) {
      setState({ loading: false, error: "plugin has no UI entry", Component: null });
      return;
    }
    setState({ loading: true, error: null, Component: null });
    loadPluginComponent(pluginId, entry, requiredUIKit, version, retry > 0 ? `${revision || "0"}_${retry}` : revision)
      .then((C) => { if (alive) setState({ loading: false, error: null, Component: C }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : String(e), Component: null }); });
    return () => { alive = false; };
  }, [pluginId, entry, requiredUIKit, version, revision, retry]);
  return state;
}

export function useHostContext(pluginId: string, admin: boolean): PluginHostContext {
  const { me } = useSession();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  return {
    pluginId,
    basePath: admin ? `/admin/plugins/${pluginId}` : `/plugins/${pluginId}`,
    admin,
    locale: i18n.language,
    theme: me.theme,
    user: { id: me.id, email: me.email, name: me.name, isAdmin: me.isAdmin },
    navigate: (path: string) => navigate(admin ? `/admin/plugins/${pluginId}${path === "/" ? "" : path}` : `/plugins/${pluginId}${path === "/" ? "" : path}`),
    apiFetch: pluginApiFetch,
  };
}

/** /plugins/:pluginId/* — a user section of an enabled plugin granted to the user. */
export function PluginRoute() {
  const { pluginId = "" } = useParams();
  const { t } = useTranslation();
  const [retry, setRetry] = useState(0);
  const cfg = useQuery({ queryKey: ["config"], queryFn: () => api.get<{ plugins?: PluginInfo[] }>("/api/v1/config"), staleTime: 0 });
  const plugin = cfg.data?.plugins?.find((p) => p.id === pluginId);
  const ctx = useHostContext(pluginId, false);
  const comp = usePluginComponent(plugin?.id, plugin?.ui.entry, plugin?.ui.uiKit, plugin?.version, plugin?.revision, retry);
  if (cfg.isLoading) return <Loading />;
  if (!plugin) return <main className="main"><Empty icon="lock" title={t("plugins.noAccess")} /></main>;
  if (comp.loading) return <Loading />;
  if (comp.error || !comp.Component) {
    return <main className="main"><Empty icon="alert" title={t("plugins.loadFailed")}>
      <span className="small muted">{comp.error}</span>
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn sm" onClick={() => { void cfg.refetch(); setRetry((n) => n + 1); }}>{t("plugins.retry")}</button>
      </div>
    </Empty></main>;
  }
  const C = comp.Component;
  return <C {...ctx} />;
}

/** /admin/plugins/:pluginId/* — an admin section of an enabled plugin. */
export function PluginAdminRoute() {
  const { pluginId = "" } = useParams();
  const { t } = useTranslation();
  const [retry, setRetry] = useState(0);
  const list = useQuery({ queryKey: ["admin", "plugins"], queryFn: () => api.get<{ items: AdminPlugin[] }>("/admin/api/v1/plugins") });
  const plugin = list.data?.items.find((p) => p.id === pluginId && p.enabled);
  const ctx = useHostContext(pluginId, true);
  const comp = usePluginComponent(plugin?.id, plugin?.uiEntry, plugin?.uiKit, plugin?.version, plugin?.revision, retry);
  if (list.isLoading) return <Loading />;
  if (!plugin) return <Empty icon="lock" title={t("plugins.noAccess")} />;
  if (comp.loading) return <Loading />;
  if (comp.error || !comp.Component) {
    return <Empty icon="alert" title={t("plugins.loadFailed")}>
      <span className="small muted">{comp.error}</span>
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn sm" onClick={() => { void list.refetch(); setRetry((n) => n + 1); }}>{t("plugins.retry")}</button>
      </div>
    </Empty>;
  }
  const C = comp.Component;
  return <C {...ctx} />;
}

export { errorText };
