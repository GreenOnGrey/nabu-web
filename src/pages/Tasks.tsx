import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../api/client";
import { keys, useAgent } from "../api/queries";
import type { AvailableModel, List, MyChannel, Task, TaskRun } from "../api/types";
import { errorText } from "../lib/errors";
import { intlLocale } from "../lib/i18n";
import { dateTime, plainText, price } from "../lib/format";
import { useEvent } from "../lib/sse";
import { Empty, Icon, Modal, Select, useToast } from "@green-on-grey/ui-kit";

const FILTERS = ["active", "done", "cancelled"] as const;
type Filter = (typeof FILTERS)[number];
const CHANNELS = ["web", "telegram", "vkteams", "email"] as const;
// FTR.NAB.TSK-0001 R1: the model of the task is stored as a pair, the value of
// the select is the pair joined by "::" ("default" — the model of the agent).
const MODEL_SEP = "::";

/** A quick action of a row does not open the panel. */
const stop = (e: ReactMouseEvent, fn: () => void) => { e.stopPropagation(); fn(); };

/** Scheduled tasks (R36, design §3.2a): the list with filters; a task opens in
 * the panel at the right (FTR.NAB.TSK-0001 R3), where it is read and changed. */
export function TasksPage() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<Filter>("active");
  const [params, setParams] = useSearchParams();
  const selected = params.get("task");
  const [cancelling, setCancelling] = useState<Task | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const tasks = useQuery({ queryKey: keys.tasks(status), queryFn: () => api.get<List<Task>>(`/api/v1/tasks?status=${status}&limit=100`) });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "cancel" | "resume" | "pause" }) => api.post<Task>(`/api/v1/tasks/${id}/${action}`),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task", v.id] });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  const runNow = useMutation({
    mutationFn: (id: string) => api.post<TaskRun>(`/api/v1/tasks/${id}/run`),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task", id] });
      qc.invalidateQueries({ queryKey: ["taskRuns", id] });
      toast({ kind: "ok", title: t("tasks.runNow.started") });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  useEvent("task.run.finished", () => {
    qc.invalidateQueries({ queryKey: ["tasks"] });
    if (selected) {
      qc.invalidateQueries({ queryKey: ["task", selected] });
      qc.invalidateQueries({ queryKey: ["taskRuns", selected] });
    }
  });
  const lng = intlLocale(i18n.language);
  const open = (id: string) => setParams((p) => { const n = new URLSearchParams(p); n.set("task", id); return n; });
  const close = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("task"); return n; });
  return (
    <div className="page">
      <h1>{t("tasks.title")}</h1>
      <div className="hintbox"><Icon name="spark" /><div>{t("tasks.hint")}<div className="small" style={{ marginTop: 4 }}><i>{t("tasks.example")}</i></div></div></div>
      <div className="mini-seg" style={{ display: "inline-flex", marginBottom: 14 }}>
        {FILTERS.map((f) => (
          <button key={f} className={status === f ? "on" : ""} aria-pressed={status === f} onClick={() => setStatus(f)}>{t(`tasks.filters.${f}`)}</button>
        ))}
      </div>
      {tasks.data?.items.length === 0 && <Empty icon="clock" title={t("tasks.empty")}>{t("tasks.emptyHint")}</Empty>}
      {(tasks.data?.items.length ?? 0) > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="t tasks-t">
            <thead><tr>
              <th>{t("tasks.cols.task")}</th><th>{t("tasks.cols.schedule")}</th><th>{t("tasks.cols.next")}</th>
              <th>{t("tasks.cols.last")}</th><th>{t("tasks.cols.channel")}</th><th />
            </tr></thead>
            <tbody>
              {tasks.data!.items.map((task) => (
                <TaskRow key={task.id} task={task} lng={lng} selected={selected === task.id} onOpen={() => open(task.id)}
                  onRun={() => runNow.mutate(task.id)} running={runNow.isPending && runNow.variables === task.id}
                  onCancel={() => setCancelling(task)} onResume={() => act.mutate({ id: task.id, action: "resume" })}
                  onPause={() => act.mutate({ id: task.id, action: "pause" })} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selected && <TaskPanel id={selected} lng={lng} onClose={close} onCancel={(task) => { setCancelling(task); }} />}
      {cancelling && (
        <Modal title={t("tasks.cancelTitle")} onClose={() => setCancelling(null)} footer={<>
          <button className="btn ghost" onClick={() => setCancelling(null)}>{t("common.back")}</button>
          <button className="btn danger" onClick={() => { act.mutate({ id: cancelling.id, action: "cancel" }); setCancelling(null); }}>{t("tasks.cancel")}</button>
        </>}>
          <p style={{ marginTop: 0 }}>{t("tasks.cancelText", { title: cancelling.title })}</p>
        </Modal>
      )}
    </div>
  );
}

function TaskRow({ task, lng, selected, onOpen, onRun, running, onCancel, onResume, onPause }: {
  task: Task; lng: string; selected: boolean; onOpen: () => void; onRun: () => void; running: boolean; onCancel: () => void; onResume: () => void; onPause: () => void;
}) {
  const { t } = useTranslation();
  const active = task.status === "active" || task.status === "paused";
  // FTR.NAB.CMN-0003 R14, design §3.8: a prepared memory task
  const memory = task.kind !== "agent";
  return (
    <tr className={`task-row${selected ? " sel" : ""}`} onClick={onOpen}>
      <td className="task-cell">
        <div className="title">{memory ? t(`tasks.memory.${task.kind}`) : task.title}</div>
        {memory && <span className="pchip"><Icon name="brain" size={11} />{t("nav.memory")}</span>}
        {!memory && task.model && <div className="small muted">{task.model.name}</div>}
        <div className="small muted task-text">{memory ? t(`tasks.memory.${task.kind}_text`) : task.instruction}</div>
      </td>
      <td>
        <span className="task-sched"><Icon name={task.schedule.kind === "cron" ? "repeat" : "clock"} size={14} />{scheduleText(t, task, lng)}</span>
        <div className="small muted">{task.schedule.timezone}</div>
      </td>
      <td>
        {task.status === "paused" ? <span className="warn-t">{t("tasks.paused")}</span>
          : task.nextRunAt ? dateTime(task.nextRunAt, lng) : <span className="muted">—</span>}
      </td>
      <td className="task-last">
        {task.lastRun ? (
          <>
            <span className={task.lastRun.status === "succeeded" ? "ok-t" : task.lastRun.status === "failed" ? "err-t" : "muted"}>
              {t(`tasks.run.${task.lastRun.status}`)}
            </span>
            <div className="small muted task-run-note">{task.lastRun.error ?? (memory ? memorySummary(t, task.lastRun.summary) : plainText(task.lastRun.summary ?? "")) ?? ""}</div>
          </>
        ) : <span className="muted">—</span>}
        {task.status === "paused" && memory && task.pauseKind && task.pauseKind !== "user" && <div className="small warn-t">{t(`comm.tasks.paused.${task.pauseKind}`, { defaultValue: task.pauseReason ?? "" })}</div>}
        {task.status === "paused" && task.pauseReason && !(memory && task.pauseKind) && <div className="small err-t">{task.pauseReason}</div>}
      </td>
      <td>{t(`channels.${task.channel}`, { defaultValue: task.channel })}</td>
      <td className="task-actions">
        <div className="task-actions-inner">
          {memory && active && <Link className="btn sm task-action task-action-icon" to="/plugins/memory?tab=tasks" onClick={(e) => e.stopPropagation()}
            title={t("tasks.memory.configure")} aria-label={t("tasks.memory.configure")}><Icon name="gear" size={15} /></Link>}
          {!memory && active && <button className="btn sm task-action task-action-icon" disabled={running} onClick={(e) => stop(e, onRun)}
            title={t("tasks.runNow.button")} aria-label={t("tasks.runNow.button")}><Icon name="play" size={15} /></button>}
          {task.status === "paused" && <button className="btn sm task-action task-action-icon" onClick={(e) => stop(e, onResume)}
            title={t("tasks.resume")} aria-label={t("tasks.resume")}><Icon name="refresh" size={15} /></button>}
          {memory && task.status === "active" && <button className="btn ghost sm task-action task-action-icon" onClick={(e) => stop(e, onPause)}
            title={t("tasks.memory.pause")} aria-label={t("tasks.memory.pause")}><Icon name="pause" size={15} /></button>}
          {!memory && active && <button className="btn sm danger task-action task-action-icon" onClick={(e) => stop(e, onCancel)}
            title={t("tasks.cancel")} aria-label={t("tasks.cancel")}><Icon name="x" size={15} /></button>}
        </div>
      </td>
    </tr>
  );
}

// ─── the panel of a task (FTR.NAB.TSK-0001 R3) ──────────────────────

type Preset = "daily" | "weekdays" | "day" | "minutes" | "cron";
type ScheduleForm = { kind: "once" | "cron"; at: string; preset: Preset; time: string; weekday: string; minutes: string; cron: string };
type Form = { title: string; instruction: string; channel: string; model: string; schedule: ScheduleForm };

/** A wall-clock "YYYY-MM-DDTHH:MM" of an instant in the time zone of the task:
 * the field of the panel is read in that zone. */
function wall(iso: string, tz: string): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
  return parts.replace(" ", "T");
}

function two(n: number): string { return String(n).padStart(2, "0"); }

/** The form of a task: the stored model as the value of the select, the cron as
 * one of the presets when it is one of them. */
function toForm(task: Task): Form {
  const model = task.model ? `${task.model.connectionId}${MODEL_SEP}${task.model.model}` : "default";
  const base: ScheduleForm = { kind: "cron", at: "", preset: "daily", time: "09:00", weekday: "1", minutes: "30", cron: "" };
  if (task.schedule.kind === "once" && task.schedule.at) {
    return { title: task.title, instruction: task.instruction, channel: task.channel, model, schedule: { ...base, kind: "once", at: wall(task.schedule.at, task.schedule.timezone) } };
  }
  const cron = task.schedule.cron ?? "";
  const daily = /^(\d+) (\d+) \* \* \*$/.exec(cron);
  const weekdays = /^(\d+) (\d+) \* \* 1-5$/.exec(cron);
  const day = /^(\d+) (\d+) \* \* (\d)$/.exec(cron);
  const every = /^\*\/(\d+) \* \* \* \*$/.exec(cron);
  const s = { ...base, kind: "cron" as const, cron, preset: "cron" as Preset };
  if (daily) { s.preset = "daily"; s.time = `${two(Number(daily[2]))}:${two(Number(daily[1]))}`; }
  else if (weekdays) { s.preset = "weekdays"; s.time = `${two(Number(weekdays[2]))}:${two(Number(weekdays[1]))}`; }
  else if (day) { s.preset = "day"; s.time = `${two(Number(day[2]))}:${two(Number(day[1]))}`; s.weekday = day[3]; }
  else if (every) { s.preset = "minutes"; s.minutes = every[1]; }
  return { title: task.title, instruction: task.instruction, channel: task.channel, model, schedule: s };
}

function buildCron(s: ScheduleForm): string {
  if (s.preset === "cron") return s.cron.trim();
  if (s.preset === "minutes") return `*/${Math.max(15, Number(s.minutes) || 15)} * * * *`;
  const [hh, mm] = s.time.split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return "";
  if (s.preset === "weekdays") return `${mm} ${hh} * * 1-5`;
  if (s.preset === "day") return `${mm} ${hh} * * ${s.weekday}`;
  return `${mm} ${hh} * * *`;
}

function scheduleKey(s: ScheduleForm): string {
  return s.kind === "once" ? `once|${s.at}` : `cron|${buildCron(s)}`;
}

function taskScheduleKey(task: Task): string {
  return task.schedule.kind === "once"
    ? `once|${task.schedule.at ? wall(task.schedule.at, task.schedule.timezone) : ""}`
    : `cron|${task.schedule.cron ?? ""}`;
}

/** The field a refusal belongs to (design §3.3), null for the footer. */
function errorField(e: unknown): "model" | "schedule" | "channel" | null {
  if (!(e instanceof ApiError)) return null;
  switch (e.code) {
    case "model_not_granted": case "invalid_model": return "model";
    case "invalid_schedule": return "schedule";
    case "invalid_channel": return "channel";
    default: return null;
  }
}

/** The local schedule check of the panel: no request for an obvious mistake. */
function scheduleProblem(s: ScheduleForm): "time" | "past" | "cron" | "step" | null {
  if (s.kind === "once") {
    if (!s.at) return "time";
    if (new Date(s.at).getTime() <= Date.now()) return "past";
    return null;
  }
  if (s.preset === "cron" && s.cron.trim().split(/\s+/).filter(Boolean).length !== 5) return "cron";
  if (s.preset === "minutes" && (Number(s.minutes) || 0) < 15) return "step";
  return null;
}

function TaskPanel({ id, lng, onClose, onCancel }: { id: string; lng: string; onClose: () => void; onCancel: (task: Task) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const task = useQuery({ queryKey: ["task", id], queryFn: () => api.get<Task>(`/api/v1/tasks/${id}`) });
  const agent = useAgent();
  const channels = useQuery({ queryKey: keys.channels, queryFn: () => api.get<{ items: MyChannel[] }>("/api/v1/channels") });
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [scheduleErr, setScheduleErr] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const dirty = useRef(false);
  const seen = useRef("");
  const requestClose = useCallback(() => {
    if (dirty.current) setConfirmClose(true);
    else onClose();
  }, [onClose]);

  // the form follows the task until the user changes something; then a change
  // made in the chat (task.updated) only raises the banner (R3)
  useEffect(() => {
    if (!task.data) return;
    const key = JSON.stringify(task.data);
    if (!dirty.current) {
      setForm(toForm(task.data));
      setChanged(false);
      seen.current = key;
    } else if (key !== seen.current) {
      setChanged(true);
    }
  }, [task.data]);
  useEvent("task.updated", () => qc.invalidateQueries({ queryKey: ["task", id] }));
  useEvent("task.run.finished", () => {
    qc.invalidateQueries({ queryKey: ["task", id] });
    qc.invalidateQueries({ queryKey: ["taskRuns", id] });
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") requestClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const edit = (patch: Partial<Form>) => {
    dirty.current = true;
    setError(null);
    setScheduleErr(null);
    setForm((f) => (f ? { ...f, ...patch } : f));
  };
  const editSchedule = (patch: Partial<ScheduleForm>) => {
    if (!form) return;
    edit({ schedule: { ...form.schedule, ...patch } });
  };
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Task>(`/api/v1/tasks/${id}`, body),
    onSuccess: (upd) => {
      dirty.current = false;
      setChanged(false);
      setError(null);
      setForm(toForm(upd));
      qc.setQueryData(["task", id], upd);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      toast({ kind: "ok", title: t("common.saved") });
    },
    onError: (e) => {
      setError(e);
      if (e instanceof ApiError && (e.code === "task_not_active" || e.code === "memory_task_locked")) {
        qc.invalidateQueries({ queryKey: ["task", id] });
      }
    },
  });
  const act = useMutation({
    mutationFn: (action: "cancel" | "pause" | "resume") => api.post<Task>(`/api/v1/tasks/${id}/${action}`),
    onSuccess: (upd) => {
      dirty.current = false;
      qc.setQueryData(["task", id], upd);
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (e) => setError(e),
  });
  const runNow = useMutation({
    mutationFn: () => api.post<TaskRun>(`/api/v1/tasks/${id}/run`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task", id] });
      qc.invalidateQueries({ queryKey: ["taskRuns", id] });
      toast({ kind: "ok", title: t("tasks.runNow.started") });
    },
    onError: (e) => setError(e),
  });
  const discard = () => {
    dirty.current = false;
    setChanged(false);
    if (task.data) setForm(toForm(task.data));
    setConfirmClose(false);
  };

  const memory = task.data ? task.data.kind !== "agent" : false;
  const editable = task.data ? task.data.kind === "agent" && (task.data.status === "active" || task.data.status === "paused") : false;
  const original = task.data ? toForm(task.data) : null;
  const body = () => {
    if (!form || !task.data) return {};
    const out: Record<string, unknown> = {};
    if (form.title !== task.data.title) out.title = form.title;
    if (form.instruction !== task.data.instruction) out.instruction = form.instruction;
    if (form.channel !== task.data.channel) out.channel = form.channel;
    if (scheduleKey(form.schedule) !== taskScheduleKey(task.data)) {
      out.schedule = form.schedule.kind === "once" ? { once: form.schedule.at } : { cron: buildCron(form.schedule) };
    }
    if (form.model !== (original?.model ?? "default")) {
      if (form.model === "default") out.model = null;
      else { const [connectionId, model] = form.model.split(MODEL_SEP); out.model = { connectionId, model }; }
    }
    return out;
  };
  const submit = () => {
    if (!form) return;
    const problem = scheduleProblem(form.schedule);
    if (problem) {
      setScheduleErr(t(`tasks.schedule.err${{ time: "Time", past: "Past", cron: "Cron", step: "Step" }[problem]}`));
      return;
    }
    setScheduleErr(null);
    save.mutate(body());
  };
  const dirtyNow = Boolean(form && original && (form.title !== original.title || form.instruction !== original.instruction ||
    form.channel !== original.channel || form.model !== original.model || scheduleKey(form.schedule) !== scheduleKey(original.schedule)));

  const closeButton = (
    <button type="button" className="iconbtn" onClick={requestClose} aria-label={t("common.close")} title={t("common.close")}><Icon name="x" size={16} /></button>
  );

  return (
    <>
      <div className="taskside-backdrop" onClick={requestClose} />
      <aside className="taskside" role="dialog" aria-modal="true" aria-label={t("tasks.panel.title")}>
        <div className="taskside-hd">
          <b>{task.data ? (memory ? t(`tasks.memory.${task.data.kind}`) : task.data.title) : t("tasks.panel.title")}</b>
          {task.data && <StatusChip t={t} task={task.data} />}
          <span className="taskside-sp" />
          {closeButton}
        </div>
        {task.isLoading && <div className="taskside-bd"><div className="small muted">{t("common.loading")}</div></div>}
        {task.error && (
          <div className="taskside-bd">
            <div className="err-text">{t("tasks.panel.notFound")}</div>
          </div>
        )}
        {task.data && form && (
          <>
            <div className="taskside-bd">
              {changed && form && (
                <div className="taskside-changed">
                  <b>{t("tasks.panel.changed")}</b>
                  <div className="small muted">{t("tasks.panel.changedText")}</div>
                  <div className="taskside-changed-actions">
                    <button type="button" className="btn ghost sm" onClick={() => setChanged(false)}>{t("tasks.panel.keepMine")}</button>
                    <button type="button" className="btn primary sm" onClick={discard}>{t("tasks.panel.reload")}</button>
                  </div>
                </div>
              )}
              {editable ? (
                <>
                  <div className="field"><div className="lab">{t("tasks.fields.title")}</div>
                    <input className="inp" value={form.title} maxLength={200} onChange={(e) => edit({ title: e.target.value })} /></div>
                  <div className="field"><div className="lab">{t("tasks.fields.instruction")}</div>
                    <textarea className="inp taskside-instruction" rows={6} value={form.instruction} onChange={(e) => edit({ instruction: e.target.value })} /></div>
                  <ScheduleEditor t={t} value={form.schedule} onChange={editSchedule} timezone={task.data.schedule.timezone} error={scheduleErr ?? (errorField(error) === "schedule" ? errorText(t, error) : null)} />
                  <div className="field"><div className="lab">{t("tasks.fields.next")}</div>
                    <div className="small">{task.data.nextRunAt ? dateTime(task.data.nextRunAt, lng) : t("tasks.paused")}</div></div>
                  <ChannelSelect t={t} value={form.channel} onChange={(channel) => edit({ channel })} channels={channels.data?.items ?? []}
                    error={errorField(error) === "channel" ? errorText(t, error) : null} />
                  <ModelSelect t={t} lng={lng} agent={agent.data} value={form.model} onChange={(model) => edit({ model })} stored={task.data.model}
                    error={errorField(error) === "model" ? errorText(t, error) : null} />
                  {error && !errorField(error) && <div className="taskside-err">{errorText(t, error)}</div>}
                </>
              ) : (
                <ReadOnlyTask t={t} task={task.data} lng={lng} />
              )}
              <div className="taskside-sec">{t("tasks.panel.runs")}</div>
              <Runs task={task.data} lng={lng} />
            </div>
            <div className="taskside-ft">
              {memory ? (
                <>
                  <Link className="btn sm task-foot-btn" to="/plugins/memory?tab=tasks"
                    title={t("tasks.memory.configure")} aria-label={t("tasks.memory.configure")}><Icon name="gear" size={15} /></Link>
                  {task.data.status === "paused"
                    ? <button type="button" className="btn task-foot-btn" onClick={() => act.mutate("resume")}
                      title={t("tasks.resume")} aria-label={t("tasks.resume")}><Icon name="refresh" size={15} /></button>
                    : task.data.status === "active" && <button type="button" className="btn ghost task-foot-btn" onClick={() => act.mutate("pause")}
                      title={t("tasks.memory.pause")} aria-label={t("tasks.memory.pause")}><Icon name="pause" size={15} /></button>}
                </>
              ) : editable ? (
                <>
                  <button type="button" className="btn danger task-foot-btn" onClick={() => onCancel(task.data)}
                    title={t("tasks.cancel")} aria-label={t("tasks.cancel")}><Icon name="x" size={15} /></button>
                  {task.data.status === "paused"
                    ? <button type="button" className="btn ghost task-foot-btn" onClick={() => act.mutate("resume")}
                      title={t("tasks.resume")} aria-label={t("tasks.resume")}><Icon name="refresh" size={15} /></button>
                    : <button type="button" className="btn ghost task-foot-btn" onClick={() => act.mutate("pause")}
                      title={t("tasks.panel.pause")} aria-label={t("tasks.panel.pause")}><Icon name="pause" size={15} /></button>}
                  <button type="button" className="btn ghost task-foot-btn" disabled={runNow.isPending} onClick={() => runNow.mutate()}
                    title={t("tasks.runNow.panel")} aria-label={t("tasks.runNow.panel")}><Icon name="play" size={15} /></button>
                </>
              ) : null}
              <span className="taskside-sp" />
              {editable && (
                <button type="button" className="btn primary task-foot-save" disabled={!dirtyNow || save.isPending} onClick={submit}>
                  {save.isPending ? t("tasks.panel.saving") : t("common.save")}
                </button>
              )}
            </div>
          </>
        )}
      </aside>
      {confirmClose && (
        <Modal title={t("tasks.panel.discardTitle")} onClose={() => setConfirmClose(false)} footer={<>
          <button className="btn ghost" onClick={() => setConfirmClose(false)}>{t("tasks.panel.keepEditing")}</button>
          <button className="btn" onClick={() => { setConfirmClose(false); onClose(); }}>{t("tasks.panel.discard")}</button>
          <button className="btn primary" disabled={save.isPending} onClick={() => { if (form && scheduleProblem(form.schedule)) { submit(); return; } setConfirmClose(false); submit(); }}>{t("common.save")}</button>
        </>}>
          <p style={{ marginTop: 0 }}>{t("tasks.panel.discardText")}</p>
        </Modal>
      )}
    </>
  );
}

function StatusChip({ t, task }: { t: (k: string) => string; task: Task }) {
  const cls = task.status === "active" ? "ok" : task.status === "paused" ? "warn" : "off";
  return <span className={`chip ${cls}`}>{t(`tasks.status.${task.status}`)}</span>;
}

function ScheduleEditor({ t, value, onChange, timezone, error }: {
  t: (k: string, o?: Record<string, unknown>) => string; value: ScheduleForm; onChange: (patch: Partial<ScheduleForm>) => void; timezone: string; error?: string | null;
}) {
  const presetLabel: Record<Preset, string> = {
    daily: t("tasks.schedule.daily"), weekdays: t("tasks.schedule.weekdays"), day: t("tasks.schedule.day"),
    minutes: t("tasks.schedule.minutes"), cron: t("tasks.schedule.cron"),
  };
  const weekdays = ["1", "2", "3", "4", "5", "6", "0"];
  const preview = value.kind === "once" ? value.at.replace("T", " ") : (humanCron(t, buildCron(value)) ?? buildCron(value));
  return (
    <div className="field">
      <div className="lab">{t("tasks.fields.schedule")}</div>
      <div className="mini-seg" style={{ display: "inline-flex", marginBottom: 8 }}>
        <button type="button" className={value.kind === "once" ? "on" : ""} onClick={() => onChange({ kind: "once" })}>{t("tasks.schedule.once")}</button>
        <button type="button" className={value.kind === "cron" ? "on" : ""} onClick={() => onChange({ kind: "cron" })}>{t("tasks.schedule.regular")}</button>
      </div>
      {value.kind === "once" ? (
        <input className="inp" type="datetime-local" value={value.at} onChange={(e) => onChange({ at: e.target.value })} />
      ) : (
        <>
          <div className="taskside-row">
            <Select value={value.preset} label={t("tasks.schedule.preset")} onChange={(preset) => onChange({ preset: preset as Preset })}
              options={(Object.keys(presetLabel) as Preset[]).map((p) => ({ value: p, label: presetLabel[p] }))} />
            {value.preset !== "minutes" && value.preset !== "cron" && (
              <input className="inp taskside-time" type="time" value={value.time} onChange={(e) => onChange({ time: e.target.value })} aria-label={t("tasks.schedule.time")} />
            )}
            {value.preset === "day" && (
              <Select value={value.weekday} label={t("tasks.schedule.weekday")} onChange={(weekday) => onChange({ weekday })}
                options={weekdays.map((d) => ({ value: d, label: t(`days.${Number(d) % 7}`) }))} />
            )}
            {value.preset === "minutes" && (
              <input className="inp taskside-time" type="number" min={15} step={5} value={value.minutes}
                onChange={(e) => onChange({ minutes: e.target.value })} aria-label={t("tasks.schedule.step")} />
            )}
          </div>
          {value.preset === "cron" && (
            <input className="inp" value={value.cron} onChange={(e) => onChange({ cron: e.target.value })} placeholder="0 10 * * 1" aria-label={t("tasks.schedule.expression")} />
          )}
        </>
      )}
      <div className="small muted taskside-preview">{preview}{value.kind === "cron" ? ` · ${timezone}` : ""}</div>
      {error && <div className="taskside-err">{error}</div>}
    </div>
  );
}

function ModelSelect({ t, lng, agent, value, onChange, stored, error }: {
  t: (k: string, o?: Record<string, unknown>) => string; lng: string; agent: { model: AvailableModel | null; availableModels: AvailableModel[] } | undefined;
  value: string; onChange: (value: string) => void; stored: Task["model"]; error?: string | null;
}) {
  const models = agent?.availableModels ?? [];
  // the list of the kit is one line per option: the model, then its connection and price
  const label = (m: AvailableModel) => (
    <span className="taskside-model-opt">
      <span>{m.name}</span>
      <span className="small muted">{m.connection}{m.price ? ` · ${t("tasks.model.price", { input: price(m.price.input, lng), output: price(m.price.output, lng) })}` : ""}</span>
    </span>
  );
  const options = [
    { value: "default", label: t("tasks.model.default", { model: agent?.model?.name ?? "—" }) },
    ...models.map((m) => ({ value: `${m.connectionId}${MODEL_SEP}${m.model}`, label: label(m) })),
  ];
  // the stored model that the user can no longer choose stays visible
  if (stored && !models.some((m) => m.connectionId === stored.connectionId && m.model === stored.model)) {
    options.push({ value: `${stored.connectionId}${MODEL_SEP}${stored.model}`, label: `${stored.name} · ${t("tasks.model.unavailable")}` });
  }
  return (
    <div className="field">
      <div className="lab">{t("tasks.fields.model")}</div>
      <Select value={value} label={t("tasks.fields.model")} onChange={onChange} options={options} />
      {stored && !stored.available && <div className="small warn-t taskside-preview">{t("tasks.model.unavailableHint")}</div>}
      {error && <div className="taskside-err">{error}</div>}
    </div>
  );
}

/** The delivery channel: only the channels the user has, and the current one. */
function ChannelSelect({ t, value, onChange, channels, error }: {
  t: (k: string, o?: Record<string, unknown>) => string; value: string; onChange: (value: string) => void;
  channels: MyChannel[]; error?: string | null;
}) {
  const known = new Map<string, boolean>();
  channels.forEach((c) => known.set(c.kind, c.available));
  const options = CHANNELS.filter((c) => c === value || known.get(c) !== false)
    .map((c) => ({ value: c as string, label: t(`channels.${c}`) }));
  const missing = CHANNELS.filter((c) => c !== value && known.get(c) === false);
  return (
    <div className="field">
      <div className="lab">{t("tasks.fields.channel")}</div>
      <Select value={value} label={t("tasks.fields.channel")} onChange={onChange} options={options} />
      {missing.length > 0 && (
        <div className="small muted taskside-preview">
          {t("tasks.panel.channelUnavailable", { channels: missing.map((c) => t(`channels.${c}`)).join(", ") })}
        </div>
      )}
      {error && <div className="taskside-err">{error}</div>}
    </div>
  );
}

function ReadOnlyTask({ t, task, lng }: { t: (k: string, o?: Record<string, unknown>) => string; task: Task; lng: string }) {
  const memory = task.kind !== "agent";
  return (
    <>
      {!memory && <div className="field"><div className="lab">{t("tasks.fields.title")}</div><div>{task.title}</div></div>}
      <div className="field"><div className="lab">{t("tasks.fields.instruction")}</div>
        <div className="taskside-text">{task.instruction}</div></div>
      <div className="field"><div className="lab">{t("tasks.fields.schedule")}</div>
        <div>{scheduleText(t, task, lng)}</div><div className="small muted">{task.schedule.timezone}</div></div>
      <div className="field"><div className="lab">{t("tasks.fields.next")}</div>
        <div>{task.nextRunAt ? dateTime(task.nextRunAt, lng) : t("tasks.paused")}</div>
        {task.status === "paused" && task.pauseReason && <div className="small err-t">{task.pauseReason}</div>}</div>
      <div className="field"><div className="lab">{t("tasks.fields.channel")}</div><div>{t(`channels.${task.channel}`, { defaultValue: task.channel })}</div></div>
      {!memory && <div className="field"><div className="lab">{t("tasks.fields.model")}</div><div>{task.model ? task.model.name : t("tasks.model.default", { model: "—" })}</div></div>}
      <div className="small muted taskside-preview">{memory ? t("tasks.panel.memoryHint") : t("tasks.panel.finishedHint")}</div>
    </>
  );
}

/** The outcome of a run of a memory task: the server stores counters, the text is ours. */
function memorySummary(t: (k: string, o?: Record<string, unknown>) => string, s: string | null): string | null {
  if (!s) return s;
  // FTR.NAB.ADM-0001 R10: a second line names the chats read up to the limit
  const nl = s.indexOf("\ntruncated:");
  if (nl >= 0) {
    let chats: Record<string, number> = {};
    try {
      const parsed: unknown = JSON.parse(s.slice(nl + "\ntruncated:".length));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) chats = parsed as Record<string, number>;
    } catch { /* the first line alone */ }
    const list = Object.entries(chats).map(([chat, count]) => t("tasks.memory.truncatedChat", { chat, count })).join("; ");
    const head = memorySummary(t, s.slice(0, nl)) ?? "";
    return list ? head + "\n" + t("tasks.memory.truncated", { chats: list }) : head;
  }
  if (s === "rate_limited") return t("tasks.memory.rateLimited");
  // FTR.NAB.CMN-0003 decision 53: the batches of an earlier run were still going
  if (s === "busy") return t("tasks.memory.busy");
  const collect = /^messages:(\d+) notes:(\d+)$/.exec(s);
  if (collect) return t("tasks.memory.collected", { messages: Number(collect[1]), notes: Number(collect[2]) });
  const items = /^items:(\d+)$/.exec(s);
  if (items) return t("tasks.memory.items", { count: Number(items[1]) });
  if (s === "nothing_to_remind") return t("tasks.memory.nothing");
  if (s === "new:0" || s === "no_sources") return t("tasks.memory.nothingNew");
  if (s.startsWith("paused:")) return t(`comm.tasks.paused.${s.slice(7)}`, { defaultValue: s });
  return s;
}

/** The schedule in the user's language for common forms, the server's text otherwise. */
function scheduleText(t: (k: string, o?: Record<string, unknown>) => string, task: Task, lng: string): string {
  const s = task.schedule;
  // the collection runs at a minute of its own inside the interval: the interval is what the user chose
  if (task.kind === "memory_collect" && task.settings?.interval) {
    return t(`comm.tasks.intervals.${task.settings.interval}`) + (task.settings.roundTheClock ? "" : ", 8:00–20:00");
  }
  if (s.kind === "once" && s.at) return t("tasks.once", { at: dateTime(s.at, lng) });
  return humanCron(t, s.cron ?? "") ?? s.human;
}

/** The human form of a cron of the common shapes, nil for a custom one. */
function humanCron(t: (k: string, o?: Record<string, unknown>) => string, cron: string): string | null {
  const m = /^(\d+) (\d+) \* \* (\*|\d|1-5)$/.exec(cron);
  if (m) {
    const time = `${m[2].padStart(2, "0")}:${m[1].padStart(2, "0")}`;
    if (m[3] === "*") return t("tasks.daily", { time });
    if (m[3] === "1-5") return t("tasks.weekdays", { time });
    return t("tasks.weekly", { time, day: t(`days.${Number(m[3]) % 7}`) });
  }
  const every = /^\*\/(\d+) \* \* \* \*$/.exec(cron);
  if (every) return t("tasks.everyMinutes", { count: Number(every[1]) });
  return null;
}

function Runs({ task, lng }: { task: Task; lng: string }) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(20);
  const runs = useQuery({ queryKey: [...keys.taskRuns(task.id), limit], queryFn: () => api.get<List<TaskRun>>(`/api/v1/tasks/${task.id}/runs?limit=${limit}`) });
  if (runs.data?.items.length === 0) return <div className="small muted">{t("tasks.noRuns")}</div>;
  return (
    <div className="runs">
      {runs.data?.items.map((r) => (
        <div className="r" key={r.id}>
          <span>{dateTime(r.startedAt, lng)}</span>
          <span className={r.status === "succeeded" ? "ok-t" : r.status === "failed" ? "err-t" : "muted"}>{t(`tasks.run.${r.status}`)}</span>
          <span className="t2" style={{ whiteSpace: "pre-line" }}>{r.errorText ?? (task.kind !== "agent" ? memorySummary(t, r.summary) : plainText(r.result ?? r.summary ?? "")) ?? ""}
            {r.manual && <span className="small muted"> · {t("tasks.run.manual")}</span>}
            {r.status === "succeeded" && r.notify === false && <span className="small muted"> · {t("tasks.run.suppressed")}</span>}
            {r.deliveryNote === "channel_unavailable" && <span className="small warn-t"> · {t("tasks.channelUnavailable")}</span>}
            {r.model && <span className="small muted"> · {r.model}</span>}
            {r.modelNote === "model_unavailable" && <span className="small warn-t"> · {t("tasks.run.modelUnavailable")}</span>}
          </span>
          {r.messageId ? <Link to="/" className="small">{t("tasks.openInChat")}</Link> : <span />}
        </div>
      ))}
      {(runs.data?.items.length ?? 0) >= limit && (
        <button type="button" className="btn ghost sm" onClick={() => setLimit(limit + 20)}>{t("tasks.panel.more")}</button>
      )}
    </div>
  );
}
