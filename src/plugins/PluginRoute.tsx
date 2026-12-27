import { useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Empty, Loading } from "@green-on-grey/ui-kit";
import { api } from "../api/client";
import type { PluginInfo } from "../api/types";
import { ChatFrame } from "../chat/ChatFrame";
import { useHostContext, usePluginComponent } from "./host";

/** /plugins/:pluginId/* — a user section of an enabled plugin granted to the user.
 * A plugin that declares ui.chatPage is rendered inside the Chat frame, in place
 * of the conversation, while the chat sidebar and commitments stay visible. */
export function PluginRoute() {
  const { pluginId = "" } = useParams();
  const { t } = useTranslation();
  const [retry, setRetry] = useState(0);
  const cfg = useQuery({ queryKey: ["config"], queryFn: () => api.get<{ plugins?: PluginInfo[] }>("/api/v1/config"), staleTime: 0 });
  const plugin = cfg.data?.plugins?.find((p) => p.id === pluginId);
  const ctx = useHostContext(pluginId, false);
  const comp = usePluginComponent(plugin?.id, plugin?.ui.entry, plugin?.ui.uiKit, plugin?.version, plugin?.revision, retry);

  let content: ReactNode;
  if (cfg.isLoading) {
    content = <Loading />;
  } else if (!plugin) {
    content = <main className="main"><Empty icon="lock" title={t("plugins.noAccess")} /></main>;
  } else if (comp.loading) {
    content = <Loading />;
  } else if (comp.error || !comp.Component) {
    content = (
      <main className="main"><Empty icon="alert" title={t("plugins.loadFailed")}>
        <span className="small muted">{comp.error}</span>
        <div style={{ marginTop: 10 }}>
          <button type="button" className="btn sm" onClick={() => { void cfg.refetch(); setRetry((n) => n + 1); }}>{t("plugins.retry")}</button>
        </div>
      </Empty></main>
    );
  } else {
    const C = comp.Component;
    content = <C {...ctx} />;
  }

  if (plugin?.ui.chatPage) {
    return (
      <ChatFrame embedded>
        <div className="plugin-chat-page">{content}</div>
      </ChatFrame>
    );
  }
  return content;
}
