import type { Metadata } from "next";

import { D, PageHead, StatusBadge, rowStyle } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { clockOf, label, t } from "@/lib/i18n";
import { casesFor } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "cases_title") };
}

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const actor = await requireActor();
  const lang = await getLang();
  const params = await searchParams;
  const search = (params.q ?? "").trim();
  const rows = await casesFor(actor, search);

  const sub =
    actor.role === "lawyer"
      ? t(lang, "cases_sub_lawyer")
      : actor.role === "secretary"
        ? t(lang, "cases_sub_secretary")
        : t(lang, "cases_sub_owner");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t(lang, "cases_title")}</h1>
          <p className="muted">
            {sub} <span className="n">{rows.length}</span> {t(lang, "records")}
          </p>
        </div>
        <div className="head-tools">
          <form className="search" method="get" action="/cases">
            <input type="search" name="q" defaultValue={search} placeholder={t(lang, "search_ph")} />
            <button className="btn ghost" type="submit">
              {t(lang, "search")}
            </button>
          </form>
          {actor.role === "owner" ? (
            <a className="btn" href="/cases/new">
              {t(lang, "open_case")}
            </a>
          ) : null}
        </div>
      </div>

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>{t(lang, "th_case")}</th>
              <th>{t(lang, "th_client")}</th>
              <th>{t(lang, "th_court")}</th>
              <th>{t(lang, "th_type")}</th>
              <th>{t(lang, "th_status")}</th>
              <th>{t(lang, "th_next_hearing")}</th>
              <th>{t(lang, "th_next_deadline")}</th>
              <th>{t(lang, "th_lawyers")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty">
                  {t(lang, "no_cases")}
                </td>
              </tr>
            ) : null}
            {rows.map((row, index) => (
              <tr key={row.id} style={rowStyle(index)}>
                <td>
                  <a className="case-no n" href={`/cases/${row.id}`}>
                    {row.case_no}
                  </a>
                  <div className="sub">{row.title}</div>
                </td>
                <td>
                  {row.client_name}
                  <div className="sub">{label(lang, row.client_kind, "kind")}</div>
                </td>
                <td>{row.court}</td>
                <td>{label(lang, row.case_type, "ct")}</td>
                <td>
                  <StatusBadge lang={lang} status={row.status} />
                </td>
                <td>
                  {row.next_hearing ? (
                    <>
                      <D lang={lang} value={row.next_hearing} />
                      <div className="sub n">{clockOf(row.next_hearing)}</div>
                    </>
                  ) : (
                    <span className="muted">{t(lang, "none_scheduled")}</span>
                  )}
                </td>
                <td>
                  {row.next_deadline ? <D lang={lang} value={row.next_deadline} /> : <span className="muted">—</span>}
                </td>
                <td className="small">{row.lawyers && row.lawyers.length > 0 ? row.lawyers : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
