import { isRtl, t, type Lang } from "@/lib/i18n";
import type { Actor } from "@/lib/auth";
import { RoleBadge } from "./ui";

const ITEMS = [
  { href: "/", key: "nav_dashboard" },
  { href: "/cases", key: "nav_cases" },
  { href: "/hearings", key: "nav_agenda" },
  { href: "/deadlines", key: "nav_deadlines" },
  { href: "/admin/users", key: "nav_users", ownerOnly: true },
  { href: "/admin/rules", key: "nav_rules", ownerOnly: true },
  { href: "/audit", key: "nav_audit", ownerOnly: true },
];

export function TopBar({ lang, actor, path }: { lang: Lang; actor: Actor; path: string }) {
  const target = isRtl(lang) ? "en" : "ar";
  const next = encodeURIComponent(path);
  return (
    <header className="topbar">
      <div className="wrap bar">
        <nav>
          {ITEMS.filter((item) => !item.ownerOnly || actor.role === "owner").map((item) => (
            <a key={item.href} href={item.href} className={path === item.href ? "on" : ""}>
              {t(lang, item.key)}
            </a>
          ))}
        </nav>
        <div className="who">
          <a className="lang-toggle" href={`/lang/${target}/?next=${next}`}>
            {t(lang, "switch_to")}
          </a>
          <RoleBadge lang={lang} role={actor.role} />
          <span className="name">{actor.fullName}</span>
          <a className="quiet" href="/logout">
            {t(lang, "sign_out")}
          </a>
        </div>
      </div>
    </header>
  );
}
