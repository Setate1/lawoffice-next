import type { Metadata } from "next";

import { D, PageHead, rowStyle } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { clockOf, t } from "@/lib/i18n";
import { agenda } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "agenda_title") };
}

export default async function HearingsPage() {
  const actor = await requireActor();
  const lang = await getLang();
  const rows = await agenda(actor, 21);
  const sub = actor.role === "lawyer" ? t(lang, "agenda_sub_lawyer") : t(lang, "agenda_sub");

  return (
    <>
      <PageHead title={t(lang, "agenda_title")} sub={sub} />
      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>{t(lang, "th_when")}</th>
              <th>{t(lang, "th_case")}</th>
              <th>{t(lang, "th_client")}</th>
              <th>{t(lang, "th_court")}</th>
              <th>{t(lang, "th_lawyers")}</th>
              <th>{t(lang, "th_purpose")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty">
                  {t(lang, "nothing_scheduled")}
                </td>
              </tr>
            ) : null}
            {rows.map((row, index) => (
              <tr key={row.id} style={rowStyle(index)}>
                <td>
                  <b>
                    <D lang={lang} value={row.starts_at} fmt="D d M" />
                  </b>
                  <div className="sub n">
                    {clockOf(row.starts_at)} · {row.duration_min} {t(lang, "min")}
                  </div>
                </td>
                <td>
                  <a className="case-no n" href={`/cases/${row.case_id}`}>
                    {row.case_no}
                  </a>
                  <div className="sub">{row.title}</div>
                </td>
                <td>{row.client_name}</td>
                <td>
                  {row.court}
                  {row.room ? (
                    <div className="sub">
                      {t(lang, "room")} <span className="n">{row.room}</span>
                    </div>
                  ) : null}
                </td>
                <td>{row.lawyer}</td>
                <td className="small">{row.purpose && row.purpose.length > 0 ? row.purpose : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
