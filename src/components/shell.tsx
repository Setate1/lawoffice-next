import { isRtl, t, type Lang } from "@/lib/i18n";
import type { Actor } from "@/lib/auth";
import { RoleBadge } from "./ui";

// The bar carries the four things the office does every day, plus one door to
// the admin areas. The three admin screens used to sit in the bar itself,
// which made it seven items long and pushed half of them off a phone screen;
// they now live behind /admin.
type Item = { href: string; label: { ar: string; en: string }; ownerOnly?: boolean };

// Short labels on purpose: five of them have to fit across a phone. The page
// each one opens keeps its full name in its own heading.
const ITEMS: Item[] = [
  { href: "/", label: { ar: "الرئيسية", en: "Home" } },
  { href: "/cases", label: { ar: "القضايا", en: "Cases" } },
  { href: "/hearings", label: { ar: "الأجندة", en: "Agenda" } },
  { href: "/deadlines", label: { ar: "المواعيد", en: "Deadlines" } },
  { href: "/admin", label: { ar: "الإدارة", en: "Admin" }, ownerOnly: true },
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
          {ITEMS.filter((item) => !item.ownerOnly || actor.role === "owner").map((item) => (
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
          <a className="quiet" href="/logout">
            {t(lang, "sign_out")}
          </a>
        </div>
      </div>
    </header>
  );
}
