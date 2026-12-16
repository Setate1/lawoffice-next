import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { archiveDocumentAction } from "@/app/actions";
import { uploadToCaseAction } from "@/app/upload-actions";
import { ConfirmSubmit } from "@/components/confirm-submit";
import {
  bookHearingAction,
  createDocumentAction,
  recordEventAction,
  setCaseStatusAction,
  setDeadlineStatusAction,
} from "@/app/actions";
import { FilePick } from "@/components/file-pick";
import { D, Forbidden, StatusBadge, rowStyle } from "@/components/ui";
import { canBookHearing, canEditCase, canOpenDocuments, canViewCase, clientIp, requireActor } from "@/lib/auth";
import { codeLabel, detailText, label, t, todayInOffice, toLocalInput, type Lang } from "@/lib/i18n";
import {
  audit,
  auditRows,
  caseLawyers,
  deadlinesForCase,
  documentsForCase,
  eventsForCase,
  getCase,
  hearingsForCase,
  lawyers,
} from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const found = await getCase(Number(id));
  return { title: found ? found.case_no : t(await getLang(), "cases_title") };
}

/** Tomorrow at ten, skipping the Friday/Saturday weekend. */
function nextWeekdayTen(): string {
  const [y, m, d] = todayInOffice().split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(day.getUTCDate() + 1);
  while (day.getUTCDay() === 5 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}T10:00`;
}

function DaysLeft({ lang, days }: { lang: Lang; days: number }) {
  const inner = (
    <>
      <span className="n">{days}</span> {t(lang, "days")}
    </>
  );
  if (days < 0) return <span className="badge st-lost">{inner}</span>;
  if (days <= 7) return <span className="badge st-on_hold">{inner}</span>;
  return <span className="muted">{inner}</span>;
}

/** A short tag for the file kind, so a row says PDF or IMG at a glance. */
function fileTag(mime: string | null): string {
  if (!mime) return "FILE";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "IMG";
  if (mime.startsWith("text/")) return "TXT";
  return "FILE";
}

function kbSize(bytes: number | null): number {
  return bytes ? Math.max(1, Math.round(bytes / 1024)) : 0;
}

const STATUSES = ["open", "on_hold", "won", "lost", "closed"];
const EVENT_TYPES = [
  ["judgment", "ev_judgment"],
  ["notification", "ev_notification"],
  ["filing", "ev_filing"],
] as const;

export default async function CaseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const actor = await requireActor();
  const lang = await getLang();
  const { id } = await params;
  const caseId = Number(id);
  const query = await searchParams;
  const newHearingId = query.new ? Number(query.new) : null;

  const found = await getCase(caseId);
  if (!found) notFound();

  if (!(await canViewCase(actor, caseId))) {
    await audit(actor, "ACCESS_DENIED", "record", null, `GET /cases/${caseId} (deny_case)`, await clientIp());
    return <Forbidden lang={lang} needed={t(lang, "deny_case")} />;
  }

  await audit(actor, "VIEW_CASE", "case", caseId, found.case_no, await clientIp());

  const docsAllowed = await canOpenDocuments(actor, caseId);
  const [lawyerRows, hearings, deadlines, events, documents, trail, lawyerChoices, edit, book] = await Promise.all([
    caseLawyers(caseId),
    hearingsForCase(caseId),
    deadlinesForCase(caseId),
    eventsForCase(caseId),
    docsAllowed ? documentsForCase(caseId) : Promise.resolve([]),
    docsAllowed ? auditRows(12, "case", caseId) : Promise.resolve([]),
    lawyers(),
    canEditCase(actor, caseId),
    canBookHearing(actor, caseId),
  ]);

  const defaultLawyer =
    lawyerRows.find((row) => row.role === "lawyer")?.id ?? lawyerRows[0]?.id ?? 0;

  return (
    <div className="case-page">
      <div className="crumbs">
        <a href="/cases">{t(lang, "nav_cases")}</a> <span>/</span> <span className="n">{found.case_no}</span>
      </div>

      <div className="page-head case-head">
        <div>
          <h1>
            <span className="n">{found.case_no}</span>
          </h1>
          <p className="case-title">{found.title}</p>
          <p className="muted">
            {found.client_name} ({label(lang, found.client_kind, "kind")}) · {found.court} · {t(lang, "opened")}{" "}
            <D lang={lang} value={found.opened_on} />
          </p>
        </div>
        <div className="head-badges">
          <StatusBadge lang={lang} status={found.status} />
          <span className="badge type">{label(lang, found.case_type, "ct")}</span>
        </div>
      </div>

      <section className="card upload-card">
        <div className="card-head">
          <h2>{lang === "ar" ? "رفع مستند على القضية" : "Upload a document"}</h2>
          <span className="muted small">
            {lang === "ar" ? "الملف زي ما هو، أو امسحه ونكتب بياناته" : "Keep the file as it is, or scan it"}
          </span>
        </div>
        <form action={uploadToCaseAction} className="card-form upload-row">
          <input type="hidden" name="caseId" value={found.id} />
          <div className="field">
            {lang === "ar" ? "الملف" : "File"}
            <FilePick lang={lang} />
          </div>
          <label className="field">
            {lang === "ar" ? "اسم المستند (اختياري)" : "Document name (optional)"}
            <input
              type="text"
              name="Title"
              maxLength={200}
              placeholder={lang === "ar" ? "لو سايبه فاضي هياخد اسم الملف" : "Left empty, it takes the file name"}
            />
          </label>
          <div className="upload-actions">
            <button className="btn" type="submit">
              {lang === "ar" ? "رفع الملف" : "Upload"}
            </button>
            <a className="btn ghost scan-cta" href={`/cases/${found.id}/scan`}>
              {lang === "ar" ? "امسح الورقة" : "Scan a paper"}
            </a>
          </div>
          <p className="upload-hint">
            {lang === "ar"
              ? "«رفع الملف» بيحفظ الورقة زي ما هي. «امسح الورقة» بيقراها ويكتب لك الاسم والتاريخ والنص، وتراجعهم قبل الحفظ."
              : "Upload keeps the paper as it is. Scan reads it and fills in the name, the date and the text for you to check before saving."}
          </p>
        </form>
      </section>

<section className="card" id="documents">
            <div className="card-head">
              <h2>{t(lang, "documents")}</h2>
              {docsAllowed ? (
                <span className="muted small">
                  <span className="n">{documents.length}</span> {t(lang, "record")}
                </span>
              ) : null}
            </div>
            {docsAllowed ? (
              <>
                <ul className="doclist doclist-open">
                  {documents.length === 0 ? <li className="empty">{t(lang, "no_docs")}</li> : null}
                  {documents.map((doc) => (
                    <li key={doc.id} className="docitem">
                      <div className="docitem-text">
                        <span className="docitem-title">{doc.title}</span>
                        <div className="sub">
                          <span className="n">v{doc.version_count}</span> · {t(lang, "saved_on_by")}{" "}
                          <D lang={lang} value={doc.last_change} /> · {doc.created_by}
                        </div>
                        {doc.file_name ? (
                          <div className="sub docitem-file">
                            <span className="doctag">{fileTag(doc.file_mime)}</span>
                            <span className="n">{doc.file_name}</span>
                            <span className="n">{kbSize(doc.file_size)} KB</span>
                          </div>
                        ) : null}
                      </div>
                      <a
                        className={doc.file_id ? "btn docopen" : "btn ghost docopen"}
                        href={doc.file_id ? `/documents/${doc.id}/view` : `/documents/${doc.id}`}
                      >
                        {doc.file_id
                          ? lang === "ar"
                            ? "افتح الملف"
                            : "Open the file"
                          : lang === "ar"
                            ? "افتح"
                            : "Open"}
                      </a>
                      {edit ? (
                        <form action={archiveDocumentAction} className="docitem-del">
                          <input type="hidden" name="documentId" value={doc.id} />
                          <ConfirmSubmit className="btn tiny ghost" message={t(lang, "confirm_delete_document")}>
                            {t(lang, "delete_document")}
                          </ConfirmSubmit>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {edit ? (
                  <div className="card-form">
                    <details className="fold">
                      <summary>{t(lang, "new_document")}</summary>
                      <form action={createDocumentAction}>
                        <input type="hidden" name="caseId" value={found.id} />
                        <label className="field">
                          {t(lang, "title")}
                          <input type="text" name="Title" maxLength={200} />
                        </label>
                        <label className="field">
                          {t(lang, "text")}
                          <textarea name="Body" rows={10} />
                        </label>
                        <label className="field">
                          {t(lang, "change_note")}
                          <input type="text" name="Note" maxLength={200} placeholder={t(lang, "note_ph")} />
                        </label>
                        <button className="btn" type="submit">
                          {t(lang, "create_document")}
                        </button>
                      </form>
                    </details>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="locked">{t(lang, "docs_locked")}</p>
            )}
      </section>

      <details className="card fold-card" id="case-data">
        <summary>
          <h2>{t(lang, "case_data")}</h2>
          <span className="fold-count">{t(lang, `st_${found.status}`)}</span>
        </summary>
        <div className="fold-body">
        <div className="case-people">
          <span className="k">{t(lang, "lawyers_on_case")}</span>
  {lawyerRows.length === 0 ? (
        <>—</>
      ) : (
        lawyerRows.map((lawyer, index) => (
          <span key={lawyer.id}>
            {lawyer.full_name}
            {lawyer.role_on_case === "lead" ? <span className="sub"> ({t(lang, "lead")})</span> : null}
            {index < lawyerRows.length - 1 ? <> · </> : null}
          </span>
        ))
      )}
        </div>
        {edit ? (
          <div className="case-status-form">
    <form action={setCaseStatusAction} className="case-status-form">
      <input type="hidden" name="caseId" value={found.id} />
      <label className="field">
        {t(lang, "case_status")}
        <select name="status" defaultValue={found.status}>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(lang, `st_${status}`)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn tiny" type="submit">
        {t(lang, "save")}
      </button>
    </form>
          </div>
        ) : null}
        <div className="case-data-actions">
          <a className="btn tiny ghost" href={`/cases/${found.id}/print`}>
            {lang === "ar" ? "تصدير PDF" : "Export PDF"}
          </a>
        </div>
        </div>
      </details>

      <details className="card fold-card" id="hearings">
        <summary>
          <h2>{t(lang, "hearings")}</h2>
          <span className="fold-count"><span className="n">{hearings.length}</span> {t(lang, "on_record")}</span>
        </summary>
        <div className="fold-body">

            <table className="table tight">
              <thead>
                <tr>
                  <th>{t(lang, "th_when")}</th>
                  <th>{t(lang, "th_court")}</th>
                  <th className="col-lawyer">{t(lang, "th_lawyers")}</th>
                  <th>{t(lang, "th_purpose")}</th>
                  <th>{t(lang, "th_booked_by")}</th>
                </tr>
              </thead>
              <tbody>
                {hearings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      {t(lang, "no_hearings")}
                    </td>
                  </tr>
                ) : null}
                {hearings.map((hearing) => (
                  <tr key={hearing.id} className={newHearingId === hearing.id ? "row-new" : undefined}>
                    <td>
                      <D lang={lang} value={hearing.starts_at} fmt="D d M Y, H:i" />
                      <div className="sub">
                        <span className="n">{hearing.duration_min}</span> {t(lang, "min")}
                      </div>
                    </td>
                    <td>
                      {hearing.court}
                      {hearing.room ? (
                        <div className="sub">
                          {t(lang, "room")} <span className="n">{hearing.room}</span>
                        </div>
                      ) : null}
                    </td>
                    <td className="col-lawyer">{hearing.lawyer}</td>
                    <td className="small">{hearing.purpose && hearing.purpose.length > 0 ? hearing.purpose : "—"}</td>
                    <td className="small muted">{hearing.booked_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {book ? (
              <div className="card-form">
                <details className="fold"><summary>{t(lang, "book_hearing")}</summary>
                <p className="muted small">{t(lang, "book_hint")}</p>
                <form action={bookHearingAction}>
                  <input type="hidden" name="caseId" value={found.id} />
                  <div className="form-row">
                    <label className="field">
                      {t(lang, "starts_at")}
                      <input type="datetime-local" name="StartsAt" defaultValue={nextWeekdayTen()} />
                    </label>
                    <label className="field">
                      {t(lang, "duration_min")}
                      <input type="number" name="DurationMin" min={15} max={480} defaultValue={60} />
                    </label>
                    <label className="field">
                      {t(lang, "court")}
                      <input type="text" name="Court" maxLength={120} defaultValue={found.court} />
                    </label>
                    <label className="field">
                      {t(lang, "room")}
                      <input type="text" name="Room" maxLength={40} />
                    </label>
                    <label className="field">
                      {t(lang, "lawyer_id")}
                      <select name="LawyerId" defaultValue={String(defaultLawyer)}>
                        {lawyerChoices.map((choice) => (
                          <option key={choice.id} value={choice.id}>
                            {choice.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field wide">
                      {t(lang, "purpose")}
                      <input type="text" name="Purpose" maxLength={200} />
                    </label>
                  </div>
                  <button className="btn" type="submit">
                    {t(lang, "book_hearing")}
                  </button>
                </form></details>
              </div>
            ) : null}
        </div>
      </details>

      <details className="card fold-card">
        <summary>
          <h2>{t(lang, "deadlines")}</h2>
          <span className="fold-count"><span className="n">{deadlines.length}</span></span>
        </summary>
        <div className="fold-body">

            <table className="table tight">
              <thead>
                <tr>
                  <th>{t(lang, "th_rule")}</th>
                  <th>{t(lang, "th_basis")}</th>
                  <th>{t(lang, "th_due")}</th>
                  <th>{t(lang, "th_left")}</th>
                  <th>{t(lang, "th_status")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {deadlines.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty">
                      {t(lang, "no_deadlines")}
                    </td>
                  </tr>
                ) : null}
                {deadlines.map((deadline, index) => (
                  <tr key={deadline.id} style={rowStyle(index)}>
                    <td>
                      <b className={lang === "ar" ? undefined : "n"}>{codeLabel(lang, deadline.code, "rule")}</b>
                      <div className="sub">{deadline.description}</div>
                    </td>
                    <td>
                      <D lang={lang} value={deadline.basis_date} />
                      <div className="sub mono n">
                        + {deadline.computed_days} {t(lang, "days")}
                      </div>
                    </td>
                    <td>
                      <b>
                        <D lang={lang} value={deadline.due_date} />
                      </b>
                      <div className="sub">{deadline.event_title}</div>
                    </td>
                    <td>
                      <DaysLeft lang={lang} days={deadline.days_left} />
                    </td>
                    <td>
                      <StatusBadge lang={lang} status={deadline.status} />
                    </td>
                    <td className="right nowrap">
                      {edit && deadline.status === "open" ? (
                        <form action={setDeadlineStatusAction}>
                          <input type="hidden" name="deadlineId" value={deadline.id} />
                          <input type="hidden" name="status" value="done" />
                          <button className="btn tiny ghost" type="submit">
                            {t(lang, "mark_done")}
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
        </div>
      </details>

      <details className="card fold-card">
        <summary>
          <h2>{t(lang, "case_events")}</h2>
          <span className="fold-count"><span className="n">{events.length}</span></span>
        </summary>
        <div className="fold-body">

            <table className="table tight">
              <thead>
                <tr>
                  <th>{t(lang, "th_date")}</th>
                  <th>{t(lang, "th_type")}</th>
                  <th>{t(lang, "th_event")}</th>
                  <th>{t(lang, "th_deadlines")}</th>
                </tr>
              </thead>
              <tbody>
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="empty">
                      {t(lang, "no_events")}
                    </td>
                  </tr>
                ) : null}
                {events.map((event, index) => (
                  <tr key={event.id} style={rowStyle(index)}>
                    <td>
                      <D lang={lang} value={event.event_date} />
                    </td>
                    <td>
                      <span className="badge type">{label(lang, event.event_type, "ev")}</span>
                    </td>
                    <td>
                      {event.title}
                      {event.notes && event.notes.length > 0 ? <div className="sub">{event.notes}</div> : null}
                    </td>
                    <td className="mono n">{event.deadline_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {edit ? (
              <div className="card-form">
                <details className="fold"><summary>{t(lang, "record_event")}</summary>
                <form action={recordEventAction}>
                  <input type="hidden" name="caseId" value={found.id} />
                  <div className="form-row">
                    <label className="field">
                      {t(lang, "event_type")}
                      <select name="EventType" defaultValue="judgment">
                        {EVENT_TYPES.map(([value, key]) => (
                          <option key={value} value={value}>
                            {t(lang, key)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      {t(lang, "event_date")}
                      <input type="date" name="EventDate" defaultValue={todayInOffice()} />
                    </label>
                    <label className="field wide">
                      {t(lang, "title")}
                      <input type="text" name="Title" maxLength={200} />
                    </label>
                    <label className="field wide">
                      {t(lang, "notes")}
                      <textarea name="Notes" rows={2} maxLength={500} />
                    </label>
                  </div>
                  <button className="btn" type="submit">
                    {t(lang, "save_event")}
                  </button>
                </form></details>
              </div>
            ) : null}
        </div>
      </details>

      <details className="card fold-card">
        <summary>
          <h2>{t(lang, "audit_trail")}</h2>
          <span className="fold-count">{t(lang, "this_case_only")}</span>
        </summary>
        <div className="fold-body">

            <ul className="trail">
              {trail.length === 0 ? <li className="empty">{t(lang, "none_logged")}</li> : null}
              {trail.map((row) => (
                <li key={row.id}>
                  <span className="t">
                    <D lang={lang} value={row.at} fmt="d M H:i" />
                  </span>{" "}
                  <b className={lang === "ar" ? undefined : "n"}>{codeLabel(lang, row.action, "act")}</b>{" "}
                  <span className="muted">{row.username}</span>
                  <div className="sub">{detailText(lang, row.detail)}</div>
                </li>
              ))}
            </ul>
            {actor.role === "owner" ? (
              <a className="more" href="/audit?entity=case">
                {t(lang, "full_audit")} ←
              </a>
            ) : null}
        </div>
      </details>
    </div>
  );
}
