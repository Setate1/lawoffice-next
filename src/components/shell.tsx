import { isRtl, t, type Lang } from "@/lib/i18n";
import type { Actor } from "@/lib/auth";
import { RoleBadge } from "./ui";

// Three items, the three things the office opens the app for. The dashboard and
// the admin screens used to sit in the bar as well, which made it seven items
// long and pushed half of them off a phone screen. الإدارة now sits quietly in
// the corner next to the name, where a once-a-week door belongs.
type Item = { href: string; label: { ar: string; en: string } };

const ITEMS: Item[] = [
  { href: "/cases", label: { ar: "القضايا", en: "Cases" } },
  { href: "/hearings", label: { ar: "الأجندة", en: "Agenda" } },
  { href: "/deadlines", label: { ar: "المواعيد", en: "Deadlines" } },
];

function labelOf(lang: Lang, item: Item): string {
  return item.label[lang];
}

/** A section stays lit for the pages inside it, not only on its own address,
 *  so a case page still shows القضايا as the place you are in. */
function isHere(path: string, href: string): boolean {
  const here = path.split("?")[0];
  if (here === href) return true;
  if (href === "/") return false;
  return here.startsWith(`${href}/`);
}

export function TopBar({ lang, actor, path }: { lang: Lang; actor: Actor; path: string }) {
  const target = isRtl(lang) ? "en" : "ar";
  const next = encodeURIComponent(path);
  return (
    <header className="topbar">
      <div className="wrap bar">
        <nav>
          {ITEMS.map((item) => (
            <a key={item.href} href={item.href} className={isHere(path, item.href) ? "on" : ""}>
              {labelOf(lang, item)}
            </a>
          ))}
        </nav>
        <div className="who">
          <a className="lang-toggle" href={`/lang/${target}/?next=${next}`}>
            {t(lang, "switch_to")}
          </a>
          <RoleBadge lang={lang} role={actor.role} />
          <span className="name">{actor.fullName}</span>
          {actor.role === "owner" ? (
            <a className="quiet" href="/admin">
              {lang === "ar" ? "الإدارة" : "Admin"}
            </a>
          ) : null}
          <a className="quiet" href="/logout">
            {t(lang, "sign_out")}
          </a>
        </div>
      </div>
    </header>
  );
}
