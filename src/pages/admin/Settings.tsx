import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import type { Harness } from "../../api/types";
import { errorText } from "../../lib/errors";
import { Icon, Modal, useToast } from "@green-on-grey/ui-kit";

interface Archive { retentionDays: number; willPurge?: number }
/** The intervals of the collection of communications (FTR.NAB.CMN-0003 R13). */
interface CollectIntervals { availableIntervals: string[]; defaultInterval: string }
const ALL_INTERVALS = ["15m", "1h", "4h", "1d"] as const;
/** The model of live dictation (FTR.NAB.CHAT-0007 R8): absent when the deployment serves none. */
export interface VoiceStream { configured: boolean; ok: boolean; engine?: string; model?: string; languages?: string[]; error?: string }
export interface Voice { configured: boolean; ok: boolean; url?: string; error?: string; stream?: VoiceStream }

/** The state of the recognizer in its line (FTR.NAB.CHAT-0001 R22, design §3.5). */
export function voiceState(v: Voice): { key: string; tone: "ok" | "review" | "none" } {
  if (v.ok) return { key: "admin.settings.voiceOk", tone: "ok" };
  return v.configured ? { key: "admin.settings.voiceDown", tone: "review" } : { key: "admin.settings.voiceOff", tone: "none" };
}

/** Settings (FTR.NAB.CMN-0002 R20, design §3.4): the retention of archived
 * accounts; before saving the number of accounts the next purge deletes is shown. */
export function SettingsAdmin() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const cur = useQuery({ queryKey: ["admin", "settings", "archive"], queryFn: () => api.get<Archive>("/admin/api/v1/settings/archive") });
  const [edited, setDays] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Archive | null>(null);
  // the version of the agent harness (the former section Harness)
  const harness = useQuery({ queryKey: ["admin", "harnesses"], queryFn: () => api.get<{ items: Harness[] }>("/admin/api/v1/harnesses") });
  // FTR.NAB.CHAT-0001 R22: the recognizer of speech
  const voice = useQuery({ queryKey: ["admin", "voice"], queryFn: () => api.get<Voice>("/admin/api/v1/voice") });
  const intervals = useQuery({ queryKey: ["admin", "settings", "memory-collect"], queryFn: () => api.get<CollectIntervals>("/admin/api/v1/settings/memory-collect") });
  const [iv, setIv] = useState<CollectIntervals | null>(null);
  const putIntervals = useMutation({
    mutationFn: (v: CollectIntervals) => api.put<CollectIntervals>("/admin/api/v1/settings/memory-collect", { availableIntervals: v.availableIntervals, defaultInterval: v.defaultInterval }),
    onSuccess: (r) => {
      setIv(r);
      qc.invalidateQueries({ queryKey: ["memory", "intervals"] });
      toast({ kind: "ok", title: t("common.saved") });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const days = edited ?? (cur.data ? String(cur.data.retentionDays) : "");
  const n = Number(days);
  const valid = Number.isInteger(n) && n >= 1 && n <= 3650;
  const dry = useMutation({
    mutationFn: () => api.put<Archive>("/admin/api/v1/settings/archive?dryRun=true", { retentionDays: n }),
    onSuccess: (r) => setConfirm(r),
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const save = useMutation({
    mutationFn: () => api.put<Archive>("/admin/api/v1/settings/archive", { retentionDays: n }),
    onSuccess: () => { setConfirm(null); qc.invalidateQueries({ queryKey: ["admin"] }); toast({ kind: "ok", title: t("common.saved") }); },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  return (
    <>
      <h2 style={{ margin: 0 }}>{t("admin.settings.title")}</h2>
      <p className="lead">{t("admin.settings.lead")}</p>
      <div className="svc" style={{ maxWidth: 560 }}>
        <div className="field">
          <label htmlFor="ret">{t("admin.settings.retention")}</label>
          <div className="row" style={{ gap: 8 }}>
            <input id="ret" className="inp" style={{ width: 120 }} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            <span className="muted">{t("admin.settings.days")}</span>
            <button className="btn primary" disabled={!valid || n === cur.data?.retentionDays || dry.isPending} onClick={() => dry.mutate()}>{t("common.save")}</button>
          </div>
          <div className="hint">{t("admin.settings.retentionHint")}</div>
        </div>
      </div>
      {/* FTR.NAB.CMN-0003 R13: the intervals of the collection the installation offers and its default */}
      {intervals.data && (
        <div className="svc" style={{ maxWidth: 560, marginTop: 14 }}>
          <div className="h"><Icon name="clock" /><b>{t("admin.settings.intervals")}</b></div>
          <div className="hint">{t("admin.settings.intervalsHint")}</div>
          <div className="row" style={{ gap: 12, flexWrap: "wrap", marginTop: 8 }}>
            {ALL_INTERVALS.map((i) => {
              const shown = iv ?? intervals.data;
              const on = shown.availableIntervals.includes(i);
              return (
                <label key={i} className="row" style={{ gap: 6 }}>
                  <input type="checkbox" checked={on} onChange={() => {
                    const available = on ? shown.availableIntervals.filter((x) => x !== i) : [...shown.availableIntervals, i]
                      .sort((a, b) => ALL_INTERVALS.indexOf(a as typeof ALL_INTERVALS[number]) - ALL_INTERVALS.indexOf(b as typeof ALL_INTERVALS[number]));
                    if (available.length === 0) return; // an installation always offers one interval
                    setIv({ availableIntervals: available, defaultInterval: available.includes(shown.defaultInterval) ? shown.defaultInterval : available[0] });
                  }} />
                  {t(`comm.tasks.intervals.${i}`)}
                </label>
              );
            })}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <label htmlFor="mc-def" className="muted">{t("admin.settings.defaultInterval")}</label>
            <select id="mc-def" className="sel" value={(iv ?? intervals.data).defaultInterval} onChange={(e) => {
              const shown = iv ?? intervals.data;
              setIv({ availableIntervals: shown.availableIntervals, defaultInterval: e.target.value });
            }}>
              {(iv ?? intervals.data).availableIntervals.map((i) => <option key={i} value={i}>{t(`comm.tasks.intervals.${i}`)}</option>)}
            </select>
            <button className="btn primary" disabled={!iv || putIntervals.isPending} onClick={() => iv && putIntervals.mutate(iv)}>{t("common.save")}</button>
          </div>
        </div>
      )}
      {harness.data?.items.map((h) => (
        <div key={h.name} className="svc" style={{ maxWidth: 560, marginTop: 14 }}>
          <div className="h"><Icon name="box" /><b>{t("admin.settings.harness", { name: t(`admin.settings.harnessNames.${h.name}`, { defaultValue: h.name }) })}</b></div>
          <div className="small t2">{t("admin.settings.version")} <span className="mono">{h.version}</span></div>
        </div>
      ))}
      {voice.data && (
        <div className="svc" style={{ maxWidth: 560, marginTop: 14 }}>
          <div className="h"><Icon name="mic" /><b>{t("admin.settings.voice")}</b>
            <span className={`st ${voiceState(voice.data).tone}`}>{t(voiceState(voice.data).key)}</span>
          </div>
          <div className="small t2">{voice.data.url ?? t("admin.settings.voiceHint")}{voice.data.error && <> · {voice.data.error}</>}</div>
          {/* FTR.NAB.CHAT-0007 R8: live dictation of the site, its engine, its model and its languages */}
          {voice.data.stream && (
            <div className="small t2" style={{ marginTop: 6 }}>
              {voice.data.stream.configured
                ? t("admin.settings.dictationOn", { engine: voice.data.stream.engine, model: voice.data.stream.model, languages: (voice.data.stream.languages ?? []).join(", ") })
                : t("admin.settings.dictationOff")}
              {voice.data.stream.configured && !voice.data.stream.ok && <> · {t("admin.settings.dictationLoading")}</>}
            </div>
          )}
        </div>
      )}
      {confirm && (
        <Modal title={t("admin.settings.confirmTitle")} onClose={() => setConfirm(null)} footer={<>
          <button className="btn ghost" onClick={() => setConfirm(null)}>{t("common.cancel")}</button>
          <button className={`btn ${confirm.willPurge ? "danger" : "primary"}`} disabled={save.isPending} onClick={() => save.mutate()}>{t("common.save")}</button>
        </>}>
          <p style={{ marginTop: 0 }}>{t("admin.settings.confirmText", { days: n })}</p>
          <div className={`hintbox${confirm.willPurge ? " warn" : ""}`}><Icon name={confirm.willPurge ? "alert" : "check"} />
            <span>{t("admin.settings.willPurge", { count: confirm.willPurge ?? 0 })}</span></div>
        </Modal>
      )}
    </>
  );
}
