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
import { bytes } from "../lib/format";
import { FileTree, Icon, Modal, useToast, type FileTreeItem } from "@green-on-grey/ui-kit";
import { AttachmentPreview, previewIcon, previewKind, type ChatAttachment } from "@green-on-grey/ui-kit/chat";

type Section = string;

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
  const [treeRev, setTreeRev] = useState(0);
  const [viewing, setViewing] = useState<ChatAttachment | null>(null);
  const [deleting, setDeleting] = useState<SpaceEntry | null>(null);
  const [editing, setEditing] = useState<OwnSkill | "new" | null>(null);
  const [params] = useSearchParams();
  const linked = params.get("path");
  const session = useSession();
  const office = !!session.config.previewOffice;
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
    setTreeRev((v) => v + 1);
    qc.invalidateQueries({ queryKey: keys.space });
  };

  const del = useMutation({
    mutationFn: (p: string) => api.del(`/api/v1/space/files?path=${encodeURIComponent(p)}&recursive=1`),
    onSuccess: () => {
      setDeleting(null);
      setTreeRev((v) => v + 1);
      qc.invalidateQueries({ queryKey: keys.space });
    },
    onError: (e) => toast({ kind: "error", title: errorText(t, e) }),
  });

  const blocks: { key: Section; root: string; title: string; icon: "terminal" | "spark" | "box"; hint?: string; actions?: ReactNode }[] = [
    { key: "context", root: ".context", title: t("space.blocks.context"), icon: "spark", hint: t("space.contextHint") },
    {
      key: "skills", root: ".skills", title: t("space.blocks.skills"), icon: "spark",
      actions: <button className="btn sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} />{t("space.skillNew")}</button>,
    },
    { key: "output", root: ".pi-output", title: t("space.blocks.output"), icon: "terminal", hint: ttl(t, s?.retention?.piOutputDays, "space.ttl.output") },
    {
      key: "other", root: "", title: t("space.blocks.other"), icon: "box", hint: ttl(t, s?.retention?.otherFileDays, "space.ttl.other"),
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
        <Block key={b.key} section={b.key} root={b.root} title={b.title} icon={b.icon} hint={b.hint} actions={b.actions}
          total={s?.sections?.[b.key]} hidden={hidden} treeRev={treeRev}
          onDelete={setDeleting} onView={setViewing} onEdit={setEditing} office={office} />
      ))}
      {(s?.extraSections ?? []).map((sec) => (
        <Block key={sec.key} section={sec.key} root={sec.root} title={t(sec.labelKey)} icon="box"
          entryLabels={Boolean(sec.entryLabels)} total={s?.sections?.[sec.key]} hidden={hidden} treeRev={treeRev}
          onDelete={setDeleting} onView={setViewing} onEdit={setEditing} office={office} />
      ))}
      {editing && <SkillModal skill={editing === "new" ? null : editing} onClose={() => setEditing(null)}
        onSaved={() => setTreeRev((v) => v + 1)} />}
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

function Block({ section, root, title, icon, hint, actions, entryLabels = false, total, hidden, treeRev, onDelete, onView, onEdit, office }: {
  section: Section; root: string; title: string; icon: "terminal" | "spark" | "box"; hint?: string; actions?: ReactNode;
  entryLabels?: boolean; total?: { bytes: number; files: number }; hidden: boolean; treeRev: number;
  onDelete: (e: SpaceEntry) => void; onView: (a: ChatAttachment) => void; onEdit: (s: OwnSkill | "new") => void;
  office: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  const [open, setOpen] = useState(false);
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
      {open && (
        <FileTree root={root} reloadKey={treeRev} empty={<span className="space-empty">{emptyText(t, section)}</span>} error={(e) => errorText(t, e)}
          load={(path) => api.get<SpaceTree>(`/api/v1/space/tree?section=${section}&path=${encodeURIComponent(path)}${hidden ? "&hidden=1" : ""}`).then((r) => r.items.map((item) => ({
            ...item,
            name: entryLabels && item.label ? item.label : item.name,
          })))}
          actions={(item) => <RowActions item={item} section={section} office={office}
            onDelete={onDelete} onView={onView} onEdit={onEdit} />} />
      )}
    </div>
  );
}

function RowActions({ item, section, office, onDelete, onView, onEdit }: {
  item: FileTreeItem; section: Section; office: boolean;
  onDelete: (e: SpaceEntry) => void; onView: (a: ChatAttachment) => void; onEdit: (s: OwnSkill | "new") => void;
}) {
  const { t } = useTranslation();
  const e = item as SpaceEntry;
  return (
    <span className="file-actions">
      {!item.isDir && <PreviewButton e={e} office={office} onOpen={() => onView(spaceAttachment(e))} />}
      {!item.isDir && <a className="iconbtn" title={t("space.download")} aria-label={t("space.download")} href={contentUrl(item.path)}><Icon name="download" size={15} /></a>}
      {item.isDir && section === "skills" && item.path.split("/").length === 3 && <button className="iconbtn" title={t("space.skillEdit")} aria-label={t("space.skillEdit")} onClick={() => onEdit({ name: item.name, description: "", valid: true })}><Icon name="edit" size={15} /></button>}
      {!item.readOnly && <button className="iconbtn" title={t("common.delete")} aria-label={t("common.delete")} onClick={() => onDelete(e)}><Icon name="trash" size={15} /></button>}
    </span>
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
  const label = t("space.preview", { name: e.name });
  return <button className="iconbtn" title={label} aria-label={label} onClick={onOpen}><Icon name={previewIcon(kind)} size={15} /></button>;
}

function SkillModal({ skill, onClose, onSaved }: { skill: OwnSkill | null; onClose: () => void; onSaved: () => void }) {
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
      qc.invalidateQueries({ queryKey: ["skills"] });
      onSaved();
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
