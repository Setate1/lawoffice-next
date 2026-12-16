import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Forbidden } from "@/components/ui";
import { canOpenDocuments, clientIp, requireActor } from "@/lib/auth";
import { fileForVersion } from "@/lib/files";
import { t } from "@/lib/i18n";
import { audit, getDocument, getVersion } from "@/lib/queries";
import { getLang } from "@/lib/request";

// The file itself, filling the screen. On a phone this is the whole point: the
// paper opens here, at a size you can read, instead of a page that only lists
// it. On a desk the same address is a wide viewer, and the bar carries a link
// that opens the file in its own tab.

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const doc = await getDocument(Number(id));
  return { title: doc ? doc.title : t(await getLang(), "documents") };
}

export default async function ViewerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const actor = await requireActor();
  const lang = await getLang();
  const { id } = await params;
  const documentId = Number(id);
  const query = await searchParams;
  const versionNo = query.v ? Number(query.v) : null;

  const doc = await getDocument(documentId);
  if (!doc) notFound();

  if (!(await canOpenDocuments(actor, doc.case_id))) {
    await audit(actor, "ACCESS_DENIED", "record", null, `GET /documents/${documentId}/view (deny_docs)`, await clientIp());
    return <Forbidden lang={lang} needed={t(lang, "deny_docs")} />;
  }

  const current = await getVersion(documentId, versionNo);
  if (!current) notFound();

  const file = await fileForVersion(current.id);
  // A document that is only text has nothing to display here; its own page is
  // the right place, so send the reader there rather than to an empty frame.
  if (!file) redirect(`/documents/${documentId}`);

  await audit(
    actor,
    "VIEW_DOCUMENT",
    "document",
    documentId,
    `version ${current.version_no} (${file.filename})`,
    await clientIp(),
  );

  const src = `/files/${file.id}`;
  const kb = Math.max(1, Math.round(file.byte_size / 1024));
  const isImage = file.mime_type.startsWith("image/");
  const isPdf = file.mime_type === "application/pdf";

  return (
    <div className="viewer">
      <div className="viewer-bar">
        <a className="btn tiny ghost" href={`/documents/${doc.id}?v=${current.version_no}`}>
          {lang === "ar" ? "رجوع للمستند" : "Back to the document"}
        </a>
        <div className="viewer-title">
          <b>{doc.title}</b>
          <span className="muted small n">
            {file.filename} · {kb} KB
          </span>
        </div>
        <div className="viewer-actions">
          <a className="btn tiny" href={src} target="_blank" rel="noreferrer">
            {isImage
              ? lang === "ar"
                ? "تاب جديد"
                : "New tab"
              : lang === "ar"
                ? "افتح الملف"
                : "Open the file"}{" "}
            ↗
          </a>
          <a className="btn tiny ghost" href={`${src}?download=1`}>
            {lang === "ar" ? "تنزيل" : "Download"}
          </a>
        </div>
      </div>

      <div className={`viewer-stage${isImage ? "" : " viewer-stage-doc"}`}>
        {isImage ? (
          <img className="viewer-img" src={src} alt={file.filename} />
        ) : (
          // #view=FitH asks the browser's own viewer to fit the page to the width
          <object className="viewer-pdf" data={`${src}#view=FitH`} type={file.mime_type}>
            {/* Shown when the browser has no viewer of its own (some Android
                builds cannot draw a PDF inside a page). The button works
                everywhere: it hands the file to whatever the phone uses. */}
            <div className="viewer-fallback">
              <p>
                {lang === "ar"
                  ? "المتصفح ده مش بيعرض الملف جوه الصفحة."
                  : "This browser does not display the file inside the page."}
              </p>
              <a className="btn" href={src} target="_blank" rel="noreferrer">
                {lang === "ar" ? "افتح الملف" : "Open the file"}
              </a>
            </div>
          </object>
        )}
      </div>

      <p className="viewer-hint">
        {isImage
          ? lang === "ar"
            ? "قرّب بإصبعين للتكبير، أو افتحه في تاب جديد بالحجم الكامل."
            : "Pinch to zoom, or open it in a new tab at full size."
          : isPdf
            ? lang === "ar"
              ? "لو الملف مش ظاهر جوه الصفحة، اضغط «افتح الملف» أو «تاب جديد»."
              : "If the file does not show here, use New tab."
            : lang === "ar"
              ? "النوع ده من الملفات بيتفتح في تاب جديد."
              : "This kind of file opens in a new tab."}
      </p>
    </div>
  );
}
