import type { Metadata } from "next";

import { recomputeDeadlineAction, setDeadlineStatusAction } from "@/app/actions";
import { D, PageHead, StatusBadge, rowStyle } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { codeLabel, label, t, type Lang } from "@/lib/i18n";
import { rules, upcomingDeadlines } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "deadlines_title") };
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

export default async function DeadlinesPage() {
  const actor = await requireActor();
  const lang = await getLang();
  const [rows, ruleRows] = await Promise.all([upcomingDeadlines(actor), rules()]);

  return (
    <>
      <PageHead title={t(lang, "deadlines_title")} sub={t(lang, "deadlines_sub")} />

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>{t(lang, "th_due")}</th>
              <th>{t(lang, "th_case")}</th>
              <th>{t(lang, "th_rule")}</th>
              <th>{t(lang, "th_basis")}</th>
              <th>{t(lang, "th_computation")}</th>
              <th>{t(lang, "th_left")}</th>
              <th>{t(lang, "th_status")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty">
                  {t(lang, "no_open_deadlines")}
                </td>
              </tr>
            ) : null}
            {rows.map((row, index) => (
              <tr key={row.id} style={rowStyle(index)}>
                <td>
                  <b>
                    <D lang={lang} value={row.due_date} />
                  </b>
                </td>
                <td>
                  <a className="case-no n" href={`/cases/${row.case_id}`}>
                    {row.case_no}
                  </a>
                  <div className="sub">{row.client_name}</div>
                </td>
                <td>
                  <b className={lang === "ar" ? undefined : "n"}>{codeLabel(lang, row.code, "rule")}</b>
                  <div className="sub">{row.description}</div>
                </td>
                <td>
                  <D lang={lang} value={row.basis_date} />
                </td>
                <td className="mono small n">
                  {row.basis_date.slice(0, 10)} + {row.computed_days} d
                </td>
                <td>
                  <DaysLeft lang={lang} days={row.days_left} />
                </td>
                <td>
                  <StatusBadge lang={lang} status={row.status} />
                </td>
                <td className="right nowrap">
                  <form action={setDeadlineStatusAction} className="inline">
                    <input type="hidden" name="deadlineId" value={row.id} />
                    <input type="hidden" name="status" value="done" />
                    <button className="btn tiny ghost" type="submit">
                      {t(lang, "done")}
                    </button>
                  </form>
                  {actor.role === "owner" ? (
                    <form action={recomputeDeadlineAction} className="inline">
                      <input type="hidden" name="deadlineId" value={row.id} />
                      <button className="btn tiny ghost" type="submit">
                        {t(lang, "recompute")}
                      </button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card note-card">
        {/* The rules behind the dates are reference: folded away, the page is
            the list of deadlines and nothing else. */}
        <details className="fold-card">
          <summary>
            <h2>{t(lang, "rules_in_force")}</h2>
          </summary>
        <table className="table tight">
          <thead>
            <tr>
              <th>{t(lang, "th_rule")}</th>
              <th>{t(lang, "th_description")}</th>
              <th>{t(lang, "th_trigger")}</th>
              <th>{t(lang, "time_allowed")}</th>
            </tr>
          </thead>
          <tbody>
            {ruleRows.map((rule) => (
              <tr key={rule.id}>
                <td className={lang === "ar" ? undefined : "mono n"}>{codeLabel(lang, rule.code, "rule")}</td>
                <td>{rule.description}</td>
                <td>{label(lang, rule.trigger_type, "tr")}</td>
                <td>
                  <span className="n">{rule.days}</span> {label(lang, rule.unit, "unit")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </details>
        {actor.role === "owner" ? (
          <a className="more" href="/admin/rules">
            {t(lang, "edit_rules")} ←
          </a>
        ) : null}
      </div>
    </>
  );
}
