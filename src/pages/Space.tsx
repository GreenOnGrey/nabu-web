import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiUrl } from "../api/base";
import { api, request } from "../api/client";
import { keys } from "../api/queries";
import type { OwnSkill, SpaceEntry, SpaceInfo, SpaceTree } from "../api/types";
import { useSession } from "../app/session";
import { loadOfficePreview } from "../chat/preview";
import { errorText } from "../lib/errors";
import { intlLocale } from "../lib/i18n";
import { bytes, dateTime } from "../lib/format";
import { Icon, Modal, useToast } from "@green-on-grey/ui-kit";
import { AttachmentPreview, previewIcon, previewKind, type ChatAttachment } from "@green-on-grey/ui-kit/chat";

type Section = "output" | "context" | "skills" | "other";

/** The personal space (FTR.NAB.SPC-0001 R1–R10): four blocks, a lazy tree,
 * folder sizes and personal skills. */
export function SpacePage() {
  const { t, i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [viewing, setViewing] = useState<ChatAttachment | null>(null);
  const [deleting, setDeleting] = useState<SpaceEntry | null>(null);
  const [editing, setEditing] = useState<OwnSkill | "new" | null>(null);
  const [params] = useSearchParams();
  const linked = params.get("path");
  const office = !!useSession().config.previewOffice;
  const info = useQuery({ queryKey: keys.space, queryFn: () => api.get<SpaceInfo>("/api/v1/space") });
  const s = info.data;

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    for (const f of Array.from(list)) {
      try {
        await request("PUT", `/api/v1/space/files?path=${encodeURIComponent("uploads/" + f.name)}`, f);
      } catch (e) {
        toast({ kind: "error", title: errorText(t, e), text: f.name });
      }
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    qc.invalidateQueries({ queryKey: ["tree"] });
    qc.invalidateQueries({ queryKey: keys.space });
  };

  const del = useMutation({
    mutationFn: (p: string) => api.del(`/api/v1/space/files?path=${encodeURIComponent(p)}&recursive=1`),
    onSuccess: () => {
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ["tree"] });
      qc.invalidateQueries({ queryKey: keys.space });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });

  const blocks: { key: Section; title: string; icon: "terminal" | "spark" | "box"; hint?: string; actions?: ReactNode }[] = [
    { key: "output", title: t("space.blocks.output"), icon: "terminal", hint: ttl(t, s?.retention?.piOutputDays, "space.ttl.output") },
    { key: "context", title: t("space.blocks.context"), icon: "spark", hint: t("space.contextHint") },
    {
      key: "skills", title: t("space.blocks.skills"), icon: "spark",
      actions: <button className="btn sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} />{t("space.skillNew")}</button>,
    },
    {
      key: "other", title: t("space.blocks.other"), icon: "box", hint: ttl(t, s?.retention?.otherFileDays, "space.ttl.other"),
      actions: <label className="small muted row" style={{ gap: 6 }}><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />{t("space.showHidden")}</label>,
    },
  ];

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div><h1>{t("space.title")}</h1><p className="lead">{t("space.lead")}</p></div>
        <button className="btn primary sm" disabled={uploading} onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} />{t("space.upload")}</button>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
      </div>
      {linked && (
        <div className="hintbox"><Icon name="files" />
          <span>{t("space.linked")} <span className="mono">{linked}</span>{" "}
            <a className="btn sm" href={contentUrl(linked)}><Icon name="download" size={14} />{t("space.download")}</a></span>
        </div>
      )}
      {s && (
        <div className="row" style={{ gap: 24, marginBottom: 18, alignItems: "center" }}>
          {s.enabled ? <span className={`statebadge ${s.state}`}>{t(`space.state.${s.state}`)}</span> : <span className="small muted">{t("space.disabled")}</span>}
          <span className="small t2">{t("space.used", { used: bytes(s.usedBytes, lng), quota: bytes(s.quotaBytes, lng) })}</span>
          <span className="quota" aria-hidden><i style={{ width: `${Math.min(100, (s.usedBytes / Math.max(1, s.quotaBytes)) * 100)}%` }} /></span>
        </div>
      )}
      {blocks.map((b) => (
        <Block key={b.key} section={b.key} title={b.title} icon={b.icon} hint={b.hint} actions={b.actions}
          total={s?.sections?.[b.key]} hidden={hidden}
          onDelete={setDeleting} onView={setViewing} onEdit={setEditing} office={office} />
      ))}
      {editing && <SkillModal skill={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Modal title={t("space.deleteFolder")} onClose={() => setDeleting(null)} footer={<>
          <button className="btn ghost" onClick={() => setDeleting(null)}>{t("common.cancel")}</button>
          <button className="btn danger" disabled={del.isPending} onClick={() => del.mutate(deleting.path)}>{t("common.delete")}</button>
        </>}>
          <p style={{ marginTop: 0 }}>{t("space.deleteText", { path: deleting.path, files: deleting.files })}</p>
        </Modal>
      )}
      {viewing && <AttachmentPreview a={viewing} load={loadSpaceFile} loadPreview={office ? loadSpacePreview : undefined} onClose={() => setViewing(null)} />}
    </div>
  );
}

function ttl(t: (k: string, o?: Record<string, unknown>) => string, days: number | undefined, key: string) {
  if (days === undefined) return undefined;
  return days === 0 ? t("space.ttl.never") : t(key, { days });
}

function Block({ section, title, icon, hint, actions, total, hidden, onDelete, onView, onEdit, office }: {
  section: Section; title: string; icon: "terminal" | "spark" | "box"; hint?: string; actions?: ReactNode;
  total?: { bytes: number; files: number }; hidden: boolean;
  onDelete: (e: SpaceEntry) => void; onView: (a: ChatAttachment) => void; onEdit: (s: OwnSkill | "new") => void;
  office: boolean;
}) {
  const { i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  const [open, setOpen] = useState(section !== "output");
  const root = section === "output" ? ".pi-output" : section === "context" ? ".context" : section === "skills" ? ".skills" : "";
  return (
    <div className="svc" style={{ marginBottom: 12 }}>
      <div className="h" style={{ cursor: "pointer" }} onClick={() => setOpen(!open)}>
        <span style={{ color: "var(--muted)" }}>{open ? "▾" : "▸"}</span>
        <Icon name={icon} size={16} />
        <b>{title}</b>
        {hint && <span className="small muted">{hint}</span>}
        <span style={{ flex: 1 }} />
        {total && <span className="small muted">{bytes(total.bytes, lng)} · {total.files}</span>}
        {actions && <span onClick={(e) => e.stopPropagation()}>{actions}</span>}
      </div>
      {open && <Tree section={section} path={root} depth={0} hidden={hidden} onDelete={onDelete} onView={onView} onEdit={onEdit} office={office} />}
    </div>
  );
}

function Tree({ section, path, depth, hidden, onDelete, onView, onEdit, office }: {
  section: Section; path: string; depth: number; hidden: boolean;
  onDelete: (e: SpaceEntry) => void; onView: (a: ChatAttachment) => void; onEdit: (s: OwnSkill | "new") => void; office: boolean;
}) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ["tree", section, path, hidden],
    queryFn: () => api.get<SpaceTree>(`/api/v1/space/tree?section=${section}&path=${encodeURIComponent(path)}${hidden ? "&hidden=1" : ""}`),
  });
  if (q.isLoading) return <div className="emptypad">{t("common.loading")}</div>;
  if (q.error) return <div className="emptypad">{errorText(t, q.error)}</div>;
  const items = q.data?.items ?? [];
  if (items.length === 0) return <div className="emptypad">{emptyText(t, section)}</div>;
  return <div>{items.map((e) => <Row key={e.path} e={e} section={section} depth={depth} hidden={hidden} onDelete={onDelete} onView={onView} onEdit={onEdit} office={office} />)}</div>;
}

function Row({ e, section, depth, hidden, onDelete, onView, onEdit, office }: {
  e: SpaceEntry; section: Section; depth: number; hidden: boolean;
  onDelete: (e: SpaceEntry) => void; onView: (a: ChatAttachment) => void; onEdit: (s: OwnSkill | "new") => void; office: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  const [open, setOpen] = useState(false);
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "56px minmax(160px,1fr) 90px 70px 160px 110px", gap: 8, alignItems: "center", padding: "6px 14px", borderTop: "1px solid var(--border)" }}>
        <span style={{ paddingLeft: depth * 16, color: "var(--muted)", cursor: e.isDir ? "pointer" : "default" }} onClick={() => e.isDir && setOpen(!open)}>
          {e.isDir ? (open ? "▾" : "▸") : ""}
        </span>
        <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={e.path}>
          {e.isDir ? <Icon name="box" size={14} /> : <Icon name="files" size={14} />} {e.name}
        </span>
        <span className="small muted" style={{ textAlign: "right" }}>{bytes(e.size, lng)}</span>
        <span className="small muted" style={{ textAlign: "right" }}>{e.isDir ? e.files : "—"}</span>
        <span className="small muted" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{e.modifiedAt ? dateTime(e.modifiedAt, lng) : "—"}</span>
        <span className="row" style={{ justifyContent: "flex-end", gap: 2, flexWrap: "nowrap" }}>
          {!e.isDir && <PreviewButton e={e} office={office} onOpen={() => onView(spaceAttachment(e))} />}
          {!e.isDir && <a className="iconbtn" title={t("space.download")} href={contentUrl(e.path)}><Icon name="download" size={15} /></a>}
          {e.isDir && section === "skills" && e.path.split("/").length === 3 && <button className="iconbtn" title={t("space.skillEdit")} onClick={() => onEdit({ name: e.name, description: "", valid: true })}><Icon name="edit" size={15} /></button>}
          {!e.readOnly && <button className="iconbtn" title={t("common.delete")} onClick={() => onDelete(e)}><Icon name="trash" size={15} /></button>}
          {e.readOnly && <Icon name="lock" size={14} />}
        </span>
      </div>
      {e.isDir && open && <Tree section={section} path={e.path} depth={depth + 1} hidden={hidden} onDelete={onDelete} onView={onView} onEdit={onEdit} office={office} />}
    </>
  );
}

function emptyText(t: (k: string) => string, section: Section) {
  switch (section) {
    case "context": return t("space.emptyContext");
    case "skills": return t("space.emptySkills");
    case "output": return t("space.emptyOutput");
    default: return t("space.emptyHint");
  }
}

function PreviewButton({ e, office, onOpen }: { e: SpaceEntry; office: boolean; onOpen: () => void }) {
  const { t } = useTranslation();
  const kind = previewKind({ fileName: e.name }, office);
  if (!kind) return null;
  return <button className="iconbtn" title={t("space.preview", { name: e.name })} onClick={onOpen}><Icon name={previewIcon(kind)} size={15} /></button>;
}

function SkillModal({ skill, onClose }: { skill: OwnSkill | null; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(skill?.name ?? "");
  const [description, setDescription] = useState(skill?.description ?? "");
  const [instructions, setInstructions] = useState("");
  const full = useQuery({
    queryKey: ["space-skill", skill?.name],
    queryFn: () => api.get<{ name: string; description: string; instructions: string }>(`/api/v1/space/skills/${encodeURIComponent(skill!.name)}`),
    enabled: !!skill,
  });
  useEffect(() => {
    if (full.data) {
      setDescription(full.data.description);
      setInstructions(full.data.instructions);
    }
  }, [full.data]);
  const save = useMutation({
    mutationFn: () => skill
      ? api.put(`/api/v1/space/skills/${encodeURIComponent(skill.name)}`, { description, instructions })
      : api.post("/api/v1/space/skills", { name, description, instructions }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tree", "skills"] });
      qc.invalidateQueries({ queryKey: ["skills"] });
      onClose();
      toast({ kind: "ok", title: t("space.skillSaved") });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });
  return (
    <Modal title={skill ? t("space.skillEdit") : t("space.skillNew")} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>{t("common.cancel")}</button>
      <button className="btn primary" disabled={save.isPending || !name || !description} onClick={() => save.mutate()}>{t("common.save")}</button>
    </>}>
      <div className="field"><label>{t("space.skillName")}</label>
        <input className="inp" value={name} disabled={!!skill} onChange={(e) => setName(e.target.value)} />
        <div className="hint">{t("space.skillNameHint")}</div></div>
      <div className="field"><label>{t("space.skillDescription")}</label>
        <input className="inp" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="field"><label>{t("space.skillInstructions")}</label>
        <textarea className="inp" value={instructions} onChange={(e) => setInstructions(e.target.value)} /></div>
    </Modal>
  );
}

const contentPath = (path: string) => `/api/v1/space/files/content?path=${encodeURIComponent(path)}`;
const contentUrl = (path: string) => apiUrl(contentPath(path));

function spaceAttachment(e: SpaceEntry): ChatAttachment {
  return { id: e.path, fileName: e.name, href: contentUrl(e.path), size: e.size };
}

const loadSpaceFile = (a: ChatAttachment) => api.blob(contentPath(a.id));
const loadSpacePreview = (a: ChatAttachment) => loadOfficePreview({ path: a.id }, a.fileName);
