import { useEffect, useState, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import type { PluginCard, PluginInfo } from "../api/types";
import { loadPluginCard, pluginApiFetch } from "../plugins/host";

/** FTR.NAB.DSH-0002 R4: a plugin card in the web chat loaded from the UI remote of the plugin. */
export function PluginCardView({ card }: { card: PluginCard }) {
  const { t, i18n } = useTranslation();
  const cfg = useQuery({ queryKey: ["config"], queryFn: () => api.get<{ plugins?: PluginInfo[] }>("/api/v1/config"), staleTime: 30_000 });
  const plugin = cfg.data?.plugins?.find((p) => p.id === card.pluginId);
  const renderer = plugin?.ui.cards?.find((c) => c.key === card.cardKey);
  const [Comp, setComp] = useState<ComponentType<Record<string, unknown>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!plugin || !renderer) return;
    setFailed(false);
    loadPluginCard(plugin.id, plugin.ui.entry, renderer.export, plugin.ui.uiKit, plugin.version,
      attempt > 0 ? `${plugin.revision || "0"}_${attempt}` : plugin.revision)
      .then((C) => { if (alive) { setComp(() => C); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [plugin?.id, plugin?.version, plugin?.revision, plugin?.ui.entry, plugin?.ui.uiKit, renderer?.export, attempt]);
  if (cfg.isLoading) return null;
  if (!plugin || !renderer || failed) {
    return <div className="plugin-card-missing small muted">
      {t("plugins.loadFailed")}
      {plugin && renderer && (
        <button type="button" className="btn sm" style={{ marginLeft: 8 }} onClick={() => { setFailed(false); setComp(null); setAttempt((n) => n + 1); void cfg.refetch(); }}>
          {t("plugins.retry")}
        </button>
      )}
    </div>;
  }
  if (!Comp) return <div className="plugin-card-loading small muted">…</div>;
  const C = Comp;
  return <C card={{ cardId: card.cardId, payload: card.payload }} locale={i18n.language} apiFetch={pluginApiFetch} />;
}
