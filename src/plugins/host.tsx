import { useEffect, useState, type ComponentType } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Empty, Loading } from "@green-on-grey/ui-kit";
import { api, request } from "../api/client";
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

/** Loads the ESM bundle declared by the plugin manifest (Module Federation-compatible entry). */
export async function loadPluginComponent(entry: string): Promise<PluginComponent> {
  if (!entry) throw new Error("plugin has no UI entry");
  const mod = (await import(/* @vite-ignore */ entry)) as PluginModule;
  const c = mod.default ?? mod.routes ?? mod.component;
  if (!c) throw new Error("UI module has no default component");
  return c;
}

export async function pluginApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (method !== "GET" && method !== "HEAD") headers.set("X-CSRF-Token", csrfToken());
  return fetch(apiUrl(path), { ...init, method, headers, credentials: "include" });
}

function usePluginComponent(entry: string | undefined) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; Component: PluginComponent | null }>({
    loading: Boolean(entry), error: null, Component: null,
  });
  useEffect(() => {
    let alive = true;
    if (!entry) {
      setState({ loading: false, error: "plugin has no UI entry", Component: null });
      return;
    }
    setState({ loading: true, error: null, Component: null });
    loadPluginComponent(entry)
      .then((C) => { if (alive) setState({ loading: false, error: null, Component: C }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : String(e), Component: null }); });
    return () => { alive = false; };
  }, [entry]);
  return state;
}

function useHostContext(pluginId: string, admin: boolean): PluginHostContext {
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
  const cfg = useQuery({ queryKey: ["config"], queryFn: () => api.get<{ plugins?: PluginInfo[] }>("/api/v1/config"), staleTime: 30_000 });
  const plugin = cfg.data?.plugins?.find((p) => p.id === pluginId);
  const ctx = useHostContext(pluginId, false);
  const comp = usePluginComponent(plugin?.ui.entry);
  if (cfg.isLoading) return <Loading />;
  if (!plugin) return <main className="main"><Empty icon="lock" title={t("plugins.noAccess")} /></main>;
  if (comp.loading) return <Loading />;
  if (comp.error || !comp.Component) {
    return <main className="main"><Empty icon="alert" title={t("plugins.loadFailed")}><span className="small muted">{comp.error}</span></Empty></main>;
  }
  const C = comp.Component;
  return <C {...ctx} />;
}

/** /admin/plugins/:pluginId/* — an admin section of an enabled plugin. */
export function PluginAdminRoute() {
  const { pluginId = "" } = useParams();
  const { t } = useTranslation();
  const list = useQuery({ queryKey: ["admin", "plugins"], queryFn: () => api.get<{ items: AdminPlugin[] }>("/admin/api/v1/plugins") });
  const plugin = list.data?.items.find((p) => p.id === pluginId && p.enabled);
  const ctx = useHostContext(pluginId, true);
  const comp = usePluginComponent(plugin?.uiEntry);
  if (list.isLoading) return <Loading />;
  if (!plugin) return <Empty icon="lock" title={t("plugins.noAccess")} />;
  if (comp.loading) return <Loading />;
  if (comp.error || !comp.Component) {
    return <Empty icon="alert" title={t("plugins.loadFailed")}><span className="small muted">{comp.error}</span></Empty>;
  }
  const C = comp.Component;
  return <C {...ctx} />;
}

export { request, errorText };
