import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import type { Harness } from "../../api/types";
import { errorText } from "../../lib/errors";
import { bytes } from "../../lib/format";
import { intlLocale } from "../../lib/i18n";
import { Icon, Modal, useToast } from "@green-on-grey/ui-kit";

interface Archive { retentionDays: number; willPurge?: number }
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
      <SpaceSettings />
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

interface SpaceRetention { piOutputDays: number; otherFileDays: number; bundleDays: number }
interface SpaceCleanup { items: { kind: string; files: number; bytes: number }[]; total: { files: number; bytes: number } }

/** FTR.NAB.SPC-0001 R12: the TTL of the space and a cleanup with a preview. */
function SpaceSettings() {
  const { t, i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  const qc = useQueryClient();
  const toast = useToast();
  const cur = useQuery({ queryKey: ["admin", "settings", "space"], queryFn: () => api.get<SpaceRetention>("/admin/api/v1/settings/space") });
  const [v, setV] = useState<SpaceRetention | null>(null);
  const r = v ?? cur.data ?? { piOutputDays: 7, otherFileDays: 30, bundleDays: 1 };
  const [cats, setCats] = useState({ output: true, other: true, bundles: true });
  const [preview, setPreview] = useState<SpaceCleanup | null>(null);
  const set = (k: keyof SpaceRetention, x: string) => setV({ ...r, [k]: Number(x) || 0 });
  const valid = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
  const save = useMutation({
    mutationFn: () => api.put<SpaceRetention>("/admin/api/v1/settings/space", { piOutputDays: r.piOutputDays, otherFileDays: r.otherFileDays, bundleDays: r.bundleDays }),
    onSuccess: () => { setV(null); qc.invalidateQueries({ queryKey: ["admin", "settings", "space"] }); toast({ kind: "ok", title: t("common.saved") }); },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const categories = (["output", "other", "bundles"] as const).filter((k) => cats[k]);
  const dry = useMutation({
    mutationFn: () => api.post<SpaceCleanup>("/admin/api/v1/settings/space/cleanup", { categories, dryRun: true }),
    onSuccess: (x) => setPreview(x),
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const run = useMutation({
    mutationFn: () => api.post<SpaceCleanup>("/admin/api/v1/settings/space/cleanup", { categories, dryRun: false }),
    onSuccess: () => { setPreview(null); qc.invalidateQueries({ queryKey: ["space"] }); toast({ kind: "ok", title: t("admin.settings.spaceCleaned") }); },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  return (
    <>
      <div className="svc" style={{ maxWidth: 560, marginTop: 14 }}>
        <div className="h"><Icon name="box" /><b>{t("admin.settings.space")}</b></div>
        <div style={{ padding: 14 }}>
          <div className="field"><label>{t("admin.settings.piOutputDays")}</label>
            <input className="inp" style={{ width: 120 }} inputMode="numeric" value={r.piOutputDays} onChange={(e) => set("piOutputDays", e.target.value)} />
            <div className="hint">{t("admin.settings.spaceDaysHint")}</div></div>
          <div className="field"><label>{t("admin.settings.otherFileDays")}</label>
            <input className="inp" style={{ width: 120 }} inputMode="numeric" value={r.otherFileDays} onChange={(e) => set("otherFileDays", e.target.value)} />
            <div className="hint">{t("admin.settings.spaceDaysHint")}</div></div>
          <div className="field"><label>{t("admin.settings.bundleDays")}</label>
            <input className="inp" style={{ width: 120 }} inputMode="numeric" value={r.bundleDays} onChange={(e) => set("bundleDays", e.target.value)} />
            <div className="hint">{t("admin.settings.bundleDaysHint")}</div></div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button className="btn primary" disabled={save.isPending || !valid(r.piOutputDays, 90) || !valid(r.otherFileDays, 365) || !valid(r.bundleDays, 90)} onClick={() => save.mutate()}>{t("common.save")}</button>
          </div>
        </div>
      </div>
      <div className="svc" style={{ maxWidth: 560, marginTop: 14 }}>
        <div className="h"><Icon name="trash" /><b>{t("admin.settings.spaceCleanup")}</b></div>
        <div style={{ padding: 14 }}>
          {(["output", "other", "bundles"] as const).map((k) => (
            <label key={k} className="small row" style={{ gap: 8, marginBottom: 6 }}>
              <input type="checkbox" checked={cats[k]} onChange={(e) => setCats({ ...cats, [k]: e.target.checked })} />
              {t(`admin.settings.spaceCategory.${k}`)}
            </label>
          ))}
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 8 }}>
            <button className="btn" disabled={!categories.length || dry.isPending} onClick={() => dry.mutate()}>{t("admin.settings.spacePreview")}</button>
          </div>
        </div>
      </div>
      {preview && (
        <Modal title={t("admin.settings.spaceCleanup")} onClose={() => setPreview(null)} footer={<>
          <button className="btn ghost" onClick={() => setPreview(null)}>{t("common.cancel")}</button>
          <button className="btn danger" disabled={run.isPending} onClick={() => run.mutate()}>{t("admin.settings.spaceCleanNow")}</button>
        </>}>
          <p style={{ marginTop: 0 }}>{t("admin.settings.spaceWillDelete", { files: preview.total.files, bytes: bytes(preview.total.bytes, lng) })}</p>
        </Modal>
      )}
    </>
  );
}
