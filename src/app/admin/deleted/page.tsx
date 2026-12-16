import type { Metadata } from "next";

import { restoreDocumentAction } from "@/app/actions";
import { D, Forbidden, PageHead } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { archivedDocuments } from "@/lib/queries";
import { getLang } from "@/lib/request";

// Where a deleted document goes. Nothing is erased: the row is marked, the
// document leaves its case and the search, and the owner can put it back from
// here. The history (versions and files) was never touched, so restoring is a
// flag, not a repair.

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "deleted_title") };
}

export default async function DeletedDocumentsPage() {
  const actor = await requireActor();
  const lang = await getLang();

  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", t(lang, "role_owner"))} />;
  }

  const rows = await archivedDocuments();

  return (
    <>
      <div className="crumbs">
        <a href="/admin">{lang === "ar" ? "الإدارة" : "Admin"}</a> <span>/</span> <span>{t(lang, "nav_deleted")}</span>
      </div>
      <PageHead title={t(lang, "deleted_title")} sub={t(lang, "deleted_sub")} />

      <section className="card">
        <div className="card-head">
          <h2>{t(lang, "deleted_title")}</h2>
          <span className="muted small">
            <span className="n">{rows.length}</span>
          </span>
        </div>
        {rows.length === 0 ? (
          <p className="locked">{t(lang, "no_deleted_docs")}</p>
        ) : (
          <table className="table tight">
            <thead>
              <tr>
                <th>{t(lang, "title")}</th>
                <th>{t(lang, "case")}</th>
                <th>{t(lang, "deleted_on_by")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <a href={`/documents/${row.id}`}>{row.title}</a>
                    <div className="sub">
                      <span className="n">{row.version_count}</span> {t(lang, "versions")}
                    </div>
                  </td>
                  <td className="n">
                    <a href={`/cases/${row.case_id}`}>{row.case_no}</a>
                  </td>
                  <td className="small">
                    <D lang={lang} value={row.deleted_at} fmt="d M Y, H:i" />
                    {row.deleted_by ? (
                      <div className="sub">
                        {t(lang, "deleted_by")} {row.deleted_by}
                      </div>
                    ) : null}
                  </td>
                  <td className="right nowrap">
                    <form action={restoreDocumentAction}>
                      <input type="hidden" name="documentId" value={row.id} />
                      <button className="btn tiny ghost" type="submit">
                        {t(lang, "restore")}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
