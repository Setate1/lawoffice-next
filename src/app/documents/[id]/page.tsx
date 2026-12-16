import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { addVersionAction } from "@/app/actions";
import { uploadVersionAction } from "@/app/upload-actions";
import { D, Forbidden } from "@/components/ui";
import { canEditCase, canOpenDocuments, clientIp, requireActor } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { fileForVersion, filesForDocument } from "@/lib/files";
import { audit, getDocument, getVersion, versionsFor } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const doc = await getDocument(Number(id));
  return { title: doc ? doc.title : t(await getLang(), "documents") };
}

export default async function DocumentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v?: string; new?: string }>;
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
    await audit(actor, "ACCESS_DENIED", "record", null, `GET /documents/${documentId} (deny_docs)`, await clientIp());
    return <Forbidden lang={lang} needed={t(lang, "deny_docs")} />;
  }

  const current = await getVersion(documentId, versionNo);
  if (!current) notFound();

  await audit(actor, "VIEW_DOCUMENT", "document", documentId, `version ${current.version_no}`, await clientIp());

  const [versions, edit, files] = await Promise.all([
    versionsFor(documentId),
    canEditCase(actor, doc.case_id),
    filesForDocument(documentId),
  ]);
  const currentFile = await fileForVersion(current.id);
  const justSaved = query.new === "1";

  return (
    <>
      <div className="crumbs">
        <a href="/">{t(lang, "nav_cases")}</a> <span>/</span>{" "}
        <a className="n" href={`/cases/${doc.case_id}`}>
          {doc.case_no}
        </a>{" "}
        <span>/</span> {doc.title}
      </div>

      <div className="page-head">
        <div>
          <h1>{doc.title}</h1>
          <p className="muted">
            {t(lang, "version")} <span className="n">{current.version_no}</span> · {t(lang, "saved_on_by")}{" "}
            <D lang={lang} value={current.created_at} fmt="d M Y, H:i" /> {t(lang, "by")} {current.created_by_name}
          </p>
        </div>
        <div className="head-badges">
          <span className="badge type">
            <span className="n">{versions.length}</span> {t(lang, "versions")}
          </span>
        </div>
      </div>

      {doc.deleted_at ? <p className="banner warn">{t(lang, "document_deleted_banner")}</p> : null}

      <div className="grid">
        <div className="col-main">
          <section className="card">
            <div className="card-head">
              <h2>
                {t(lang, "version")} <span className="n">{current.version_no}</span>
              </h2>
              <span className="mono small muted n">sha256 {current.sha256.slice(0, 16)}…</span>
            </div>
            {currentFile ? (
              <div className="file-open">
                <a className="btn file-open-btn" href={`/documents/${doc.id}/view?v=${current.version_no}`}>
                  {lang === "ar" ? "افتح الملف" : "Open the file"}
                </a>
                <div className="file-open-meta">
                  <span className="n">{currentFile.filename}</span>
                  <span className="muted small n">
                    {Math.max(1, Math.round(currentFile.byte_size / 1024))} KB · {currentFile.mime_type}
                  </span>
                </div>
                <a
                  className="quiet small file-open-new"
                  href={`/files/${currentFile.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {lang === "ar" ? "في تاب جديد" : "In a new tab"} ↗
                </a>
              </div>
            ) : null}
            <pre className="doc">{current.body}</pre>
            {current.note && current.note.length > 0 ? (
              <div className="doc-note">
                {t(lang, "note")}: {current.note}
              </div>
            ) : null}
          </section>

          {edit ? (
            <section className="card">
              <div className="card-head">
                <h2>{t(lang, "save_version")}</h2>
                <span className="muted small">{t(lang, "old_never_overwritten")}</span>
              </div>
              <form action={addVersionAction} className="card-form">
                <input type="hidden" name="documentId" value={doc.id} />
                <label className="field">
                  {t(lang, "text")}
                  <textarea name="Body" rows={10} defaultValue={current.body} />
                </label>
                <label className="field">
                  {t(lang, "change_note")}
                  <input type="text" name="Note" maxLength={200} placeholder={t(lang, "note_ph")} />
                </label>
                <button className="btn" type="submit">
                  {t(lang, "save_as")} <span className="n">{current.version_no + 1}</span>
                </button>
              </form>
              <form action={uploadVersionAction} className="card-form upload-form">
                <input type="hidden" name="documentId" value={doc.id} />
                <div className="form-title">
                  {t(lang, "version")} <span className="n">{current.version_no + 1}</span>{" "}
                  {lang === "ar" ? "كملف مرفوع" : "as an uploaded file"}
                </div>
                <label className="field">
                  {lang === "ar" ? "الملف (PDF أو صورة)" : "File (PDF or image)"}
                  <input type="file" name="File" accept="application/pdf,image/*,text/plain" required />
                </label>
                <label className="field">
                  {t(lang, "change_note")}
                  <input type="text" name="Note" maxLength={200} placeholder={t(lang, "note_ph")} />
                </label>
                <button className="btn" type="submit">
                  {lang === "ar" ? "رفع الملف" : "Upload"}
                </button>
              </form>
            </section>
          ) : null}
        </div>

        <div className="col-side">
          <section className="card">
            <div className="card-head">
              <h2>{t(lang, "history")}</h2>
            </div>
            <ul className="versions">
              {versions.map((version) => {
                const classes = [
                  version.version_no === current.version_no ? "on" : "",
                  justSaved && version.version_no === current.version_no ? "row-new" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <li key={version.id} className={classes || undefined}>
                    <a href={`/documents/${doc.id}?v=${version.version_no}`}>
                      {t(lang, "version")} <span className="n">{version.version_no}</span>
                    </a>
                    <div className="sub">
                      <D lang={lang} value={version.created_at} fmt="d M Y, H:i" /> · {version.created_by}
                    </div>
                    <div className="sub">
                      <span className="n">{version.chars}</span> {t(lang, "chars")}
                      {version.note && version.note.length > 0 ? <> · {version.note}</> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
