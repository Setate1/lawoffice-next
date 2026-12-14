import type { Metadata } from "next";

import { Forbidden } from "@/components/ui";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "forbidden_title") };
}

export default async function ForbiddenPage({
  searchParams,
}: {
  searchParams: Promise<{ rule?: string }>;
}) {
  const lang = await getLang();
  const params = await searchParams;
  const rule = (params.rule ?? "").trim();
  const needed = rule.length > 0 ? t(lang, rule) : null;
  return <Forbidden lang={lang} needed={needed} />;
}
