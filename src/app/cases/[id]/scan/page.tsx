import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Forbidden } from "@/components/ui";
import { canEditCase, requireActor } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { getCase } from "@/lib/queries";
import { getLang } from "@/lib/request";
import { scanConfigured } from "@/lib/scan";

import { ScanClient } from "./scan-client";

// One paper, one page: photograph it, read it, correct it, save it. This is a
// page of its own rather than another form on the case page, because the read
// needs a moment and the fields need room to be corrected.

const TEXT = {
  ar: {
    title: "امسح ورقة",
    sub: "صوّر الورقة، والنظام يكتب لك الاسم والتاريخ والنص في الخانات. راجعهم قبل الحفظ.",
    back: "رجوع للقضية",
    docs: "مستندات القضية",
  },
  en: {
    title: "Scan a paper",
    sub: "Photograph the paper; the system writes the name, the date and the text into the fields. Check them before saving.",
    back: "Back to the case",
    docs: "The case's documents",
  },
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const found = await getCase(Number(id));
  const lang = await getLang();
  return { title: found ? `${TEXT[lang].title} · ${found.case_no}` : t(lang, "documents") };
}

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const lang = await getLang();
  const s = TEXT[lang];
  const { id } = await params;
  const caseId = Number(id);
  if (!Number.isInteger(caseId) || caseId <= 0) notFound();

  const found = await getCase(caseId);
  if (!found) notFound();

  if (!(await canEditCase(actor, caseId))) {
    return <Forbidden lang={lang} needed={t(lang, "deny_docs")} />;
  }

  // The page works either way: without a key it is a plain upload with a typed
  // name and text, and it says so instead of failing silently.
  const configured = scanConfigured();

  return (
    <>
      <div className="crumbs">
        <a href="/cases">{t(lang, "nav_cases")}</a> <span>/</span>{" "}
        <a className="n" href={`/cases/${caseId}`}>
          {found.case_no}
        </a>{" "}
        <span>/</span> {s.title}
      </div>

      <div className="page-head">
        <div>
          <h1>{s.title}</h1>
          <p className="muted">{s.sub}</p>
        </div>
        <div className="head-tools">
          <a className="btn ghost" href={`/cases/${caseId}#documents`}>
            {s.docs}
          </a>
          <a className="btn ghost" href={`/cases/${caseId}`}>
            {s.back}
          </a>
        </div>
      </div>

      {configured ? null : (
        <p className="banner warn">
          {lang === "ar"
            ? "المسح مش مفعّل على السيرفر. تقدر تكتب الاسم والنص بنفسك وتحفظ عادي."
            : "Scanning is not switched on for this server. You can type the name and text and save as usual."}
        </p>
      )}

      <ScanClient caseId={caseId} caseNo={found.case_no} lang={lang} />
    </>
  );
}
