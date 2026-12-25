import { useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { keys } from "../api/queries";
import type { Me } from "../api/types";
import { LANGUAGES, LANGUAGE_NAMES, LANGUAGE_SHORT, setDocumentLanguage } from "../lib/i18n";
import { Avatar, Icon, Select, useOutside } from "@green-on-grey/ui-kit";
import { useSession } from "./session";

/** Common time zones offered in the profile; the browser's own zone comes first. */
const ZONES = ["Europe/Moscow", "Europe/Kaliningrad", "Europe/Samara", "Asia/Yekaterinburg", "Asia/Novosibirsk",
  "Asia/Krasnoyarsk", "Asia/Irkutsk", "Asia/Vladivostok", "Europe/Berlin", "Europe/London", "Europe/Madrid",
  "Asia/Shanghai", "America/New_York", "America/Los_Angeles", "UTC"];

/** Group tags of the profile (FTR.NAB.CMN-0012 R6): the administrator role
 * first, then non-built-in memberships; the built-in "all" is not shown. */
export function profileGroupTags(groups: Me["groups"] | undefined, isAdmin: boolean, adminRole: string): string[] {
  const tags = isAdmin ? [adminRole] : [];
  for (const g of groups ?? []) {
    if (!g.builtin) tags.push(g.name);
  }
  return tags;
}

/** The profile menu (R31, design §3.6): language in one line, time zone,
 * theme, Connections (FTR.NAB.CMN-0003 design, decision 23), Administration
 * for administrators, sign out. */
export function ProfileMenu({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { me } = useSession();
  const qc = useQueryClient();
  // FTR.NAB.CMN-0012 R6: reopening the menu asks for the current groups.
  useEffect(() => { void qc.invalidateQueries({ queryKey: keys.me }); }, [qc]);
  const close = useCallback(() => onClose(), [onClose]);
  const ref = useOutside<HTMLDivElement>(true, close);
  const patch = useMutation({
    mutationFn: (p: Partial<Pick<Me, "language" | "theme" | "timezone">>) => api.patch("/api/v1/me", p),
    onMutate: (p) => qc.setQueryData<Me>(keys.me, (old) => (old ? { ...old, ...p } : old)),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
  const browserZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = Array.from(new Set([me.timezone, browserZone, ...ZONES])).filter(Boolean);
  const adminRole = t("admin.groups.admins");
  const groupTags = profileGroupTags(me.groups, me.isAdmin, adminRole);

  const setLanguage = (lng: string) => {
    i18n.changeLanguage(lng);
    setDocumentLanguage(lng);
    patch.mutate({ language: lng });
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      qc.clear();
      window.location.href = "/login";
    }
  };

  return (
    <div className="menu" ref={ref} role="dialog" aria-label={t("profile.title")}>
      <div className="sec">
        <div className="line" style={{ justifyContent: "flex-start", gap: 10 }}>
          <Avatar name={me.name || me.email} url={me.avatarUrl} />
          <div style={{ minWidth: 0 }}>
            <b>{me.name || me.email}</b>
            <div className="small muted" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{me.email}</div>
          </div>
        </div>
        {/* FTR.NAB.CMN-0012 R6: the user's groups, read-only tags */}
        <div className="line" style={{ alignItems: "flex-start", marginTop: 10 }}>
          <span>{t("profile.groups")}</span>
          <span className="ctlrow">
            <span className="chips" style={{ justifyContent: "flex-end" }} title={groupTags.join(", ")}>
              {groupTags.map((tag, i) => <span key={`${tag}-${i}`} className="chip">{i === 0 && me.isAdmin && <Icon name="lock" size={12} />}{tag}</span>)}
              {groupTags.length === 0 && <span className="muted">—</span>}
            </span>
          </span>
        </div>
      </div>
      <div className="sec">
        <div className="line">
          <span>{t("profile.language")}</span>
          <span className="ctlrow">
            <span className="mini-seg">
              {LANGUAGES.map((l) => (
                <button key={l} className={me.language === l ? "on" : ""} lang={l} title={LANGUAGE_NAMES[l]} aria-label={LANGUAGE_NAMES[l]}
                  aria-pressed={me.language === l} onClick={() => setLanguage(l)}>
                  {LANGUAGE_SHORT[l]}
                </button>
              ))}
            </span>
          </span>
        </div>
        <div className="line" style={{ marginTop: 12 }}>
          <span>{t("profile.theme")}</span>
          <span className="ctlrow">
            <span className="mini-seg">
              {(["light", "dark"] as const).map((th) => (
                <button key={th} className={me.theme === th ? "on" : ""} aria-pressed={me.theme === th} onClick={() => patch.mutate({ theme: th })}>
                  {t(`profile.themes.${th}`)}
                </button>
              ))}
            </span>
          </span>
        </div>
        <div className="line" style={{ marginTop: 12 }}>
          <span>{t("profile.timezone")}</span>
          <span className="ctlrow" style={{ display: "grid", width: 180 }}>
            <Select value={me.timezone} label={t("profile.timezone")}
              onChange={(timezone) => patch.mutate({ timezone })}
              options={zones.map((z) => ({ value: z, label: z }))} />
          </span>
        </div>
      </div>
      <div className="sec">
        <Link className="action" to="/connections" onClick={onClose}><Icon name="plug" />{t("nav.connections")}</Link>
        {me.isAdmin && <Link className="action" to="/admin" onClick={onClose}><Icon name="wrench" />{t("profile.admin")}</Link>}
      </div>
      <div className="sec">
        <button className="action danger" onClick={logout}><Icon name="out" />{t("profile.logout")}</button>
      </div>
    </div>
  );
}
