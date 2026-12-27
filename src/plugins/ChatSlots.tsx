import { useEffect, useState, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { PluginInfo } from "../api/types";
import { loadPluginCard, useHostContext } from "./host";

function useConfigPlugins() {
  return useQuery({ queryKey: ["config"], queryFn: () => api.get<{ plugins?: PluginInfo[] }>("/api/v1/config"), staleTime: 0 });
}

function usePluginSlot(exportName: string, find: (p: PluginInfo) => { plugin: PluginInfo; expose: string } | null) {
  const cfg = useConfigPlugins();
  const [Component, setComponent] = useState<ComponentType<Record<string, unknown>> | null>(null);
  const [pluginId, setPluginId] = useState<string | null>(null);
  useEffect(() => {
    const plugins = cfg.data?.plugins ?? [];
    const found = plugins.map(find).find((x): x is { plugin: PluginInfo; expose: string } => Boolean(x));
    if (!found) { setComponent(null); setPluginId(null); return; }
    let alive = true;
    setPluginId(found.plugin.id);
    loadPluginCard(found.plugin.id, found.plugin.ui.entry, found.expose, found.plugin.ui.uiKit, found.plugin.version, found.plugin.revision)
      .then((C) => { if (alive) setComponent(() => C); })
      .catch(() => { if (alive) setComponent(null); });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.data?.plugins, exportName]);
  return { Component, pluginId };
}

/** Host slot in the left chat navigation before the topics list (FTR.NAB.PLG-0001 R2). */
export function PluginChatNav({ conversationId, projectId }: { conversationId?: string; projectId?: string | null }) {
  const { Component, pluginId } = usePluginSlot("chatNav", (p) => {
    const slot = p.ui.chatNav?.find((s) => s.before === "topics") ?? p.ui.chatNav?.[0];
    return slot ? { plugin: p, expose: slot.export } : null;
  });
  const plugin = pluginId ?? "unknown";
  const ctx = useHostContext(plugin, false);
  if (!Component || !pluginId) return null;
  return <Component {...ctx} conversationId={conversationId ?? null} projectId={projectId ?? null} />;
}

/** Host slot in the chat header for the project context of the current theme. */
export function PluginChatContext({ conversationId, projectId }: { conversationId: string; projectId?: string | null }) {
  const { Component, pluginId } = usePluginSlot("chatContext", (p) => {
    const slot = p.ui.chatContext?.[0];
    return slot ? { plugin: p, expose: slot.export } : null;
  });
  const plugin = pluginId ?? "unknown";
  const ctx = useHostContext(plugin, false);
  if (!Component || !pluginId) return null;
  return <Component {...ctx} conversationId={conversationId} projectId={projectId ?? null} />;
}
