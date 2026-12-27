import { Link, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useConfig } from "../api/queries";
import { Avatar, TopBar, type LinkComponent } from "@green-on-grey/ui-kit";
import { AdminNav } from "../pages/admin/nav";
import { isAdminPath } from "../pages/admin/paths";
import { ProfileMenu } from "./ProfileMenu";
import { useSession } from "./session";

// The sections of the site (FTR.NAB.CMN-0001 design §2; the order and the
// place of Connections — FTR.NAB.CMN-0003 design, decisions 21–23): Chat,
// Space, Tasks and the plugin sections in the top menu, and behind a burger on a phone;
// Connections live in the profile menu the avatar opens.
export const SECTIONS = [
  { to: "/", key: "chat", match: (p: string) => p === "/" || p.startsWith("/chat") },
  { to: "/space", key: "space", match: (p: string) => p.startsWith("/space") },
  { to: "/tasks", key: "tasks", match: (p: string) => p.startsWith("/tasks") },
] as const;

/** The link of the router for the top bar of the kit (FTR.NAB.CMN-0005 arch §4.2). */
const RouterLink: LinkComponent = ({ href, ...rest }) => <Link to={href} {...rest} />;

const profileMenu = (close: () => void) => <ProfileMenu onClose={close} />;

// FTR.NAB.CMN-0005 design §4: in the administration the burger of a phone holds its sections
const adminNav = (close: () => void) => <AdminNav onPick={close} />;

export function Shell() {
  const { t } = useTranslation();
  const { me } = useSession();
  const cfg = useConfig();
  const location = useLocation();
  // A plugin page embedded into Chat belongs to the Chat section.
  const chatPlugin = (cfg.data?.plugins ?? []).some((p) => p.ui.chatPage &&
    (location.pathname === `/plugins/${p.id}` || location.pathname.startsWith(`/plugins/${p.id}/`)));
  const inChat = location.pathname === "/" || location.pathname.startsWith("/chat") || chatPlugin;
  // FTR.NAB.PLG-0001 R3: the order and the visible sections come from the core config.
  const menu = cfg.data?.menu && cfg.data.menu.length > 0
    ? cfg.data.menu.map((it) => {
        const isCore = it.kind === "core";
        const label = isCore ? t(`nav.${it.key}`) : t(it.labelKey ?? "", { defaultValue: it.label || it.key });
        return {
          key: it.key, label, href: it.href,
          active: it.key === "chat" ? inChat : it.href === "/" ? location.pathname === "/" : location.pathname === it.href || location.pathname.startsWith(it.href + "/"),
        };
      })
    : SECTIONS.map((s) => ({ key: s.key, label: t(`nav.${s.key}`), href: s.to, active: s.key === "chat" ? inChat : s.match(location.pathname) }));
  return (
    <div className="app">
      <TopBar logo="/logo.jpg" name="Nabu" Link={RouterLink} profileMenu={profileMenu}
        sections={menu}
        avatar={<Avatar name={me.name || me.email} url={me.avatarUrl} />}
        menu={me.isAdmin && isAdminPath(location.pathname) ? { label: t("admin.title"), render: adminNav } : undefined} />
      <div className="nbody">
        <Outlet />
      </div>
    </div>
  );
}
