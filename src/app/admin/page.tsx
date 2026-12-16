import type { Metadata } from "next";

import { Forbidden, PageHead } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/request";

// The three admin screens, behind one door. They are not part of the daily
// work, so they left the top bar; this page is the small list of what is in
// there, each tile one sentence long.

const TEXT = {
  ar: {
    title: "الإدارة",
    sub: "إعدادات المكتب وسجله. مش جزء من الشغل اليومي.",
    users: "إضافة حساب جديد أو إيقاف حساب.",
    rules: "المدد اللي بتتحسب منها المواعيد النهائية.",
    audit: "كل حركة اتعملت في النظام، بالتاريخ والوقت.",
    deleted: "المستندات اللي اتشالت من القضايا، وترجّعها لو احتجتها.",
  },
  en: {
    title: "Admin",
    sub: "The office settings and its record. Not part of the daily work.",
    users: "Add an account, or disable one.",
    rules: "The periods the deadlines are counted from.",
    audit: "Every action taken in the system, with its date and time.",
    deleted: "Documents taken off a case, and putting one back.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: TEXT[lang].title };
}

export default async function AdminPage() {
  const actor = await requireActor();
  const lang = await getLang();
  const s = TEXT[lang];

  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", t(lang, "role_owner"))} />;
  }

  const tiles = [
    { href: "/admin/users", title: t(lang, "nav_users"), text: s.users },
    { href: "/admin/rules", title: t(lang, "nav_rules"), text: s.rules },
    { href: "/audit", title: t(lang, "nav_audit"), text: s.audit },
    { href: "/admin/deleted", title: t(lang, "nav_deleted"), text: s.deleted },
  ];

  return (
    <>
      <PageHead title={s.title} sub={s.sub} />
      <div className="admin-grid">
        {tiles.map((tile) => (
          <a key={tile.href} className="admin-tile" href={tile.href}>
            <b>{tile.title}</b>
            <span>{tile.text}</span>
          </a>
        ))}
      </div>
    </>
  );
}
