import type { Metadata } from "next";

import { D, PageHead, StatusBadge } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { clockOf, t, type Lang } from "@/lib/i18n";
import { agenda, casesFor, upcomingDeadlines } from "@/lib/queries";
import { getLang } from "@/lib/request";

// The landing page for a signed-in user: the office at a glance. Every number
// and every row comes from the same queries the full pages use, so the role
// rules are the ones already in force: a lawyer sees only their own cases and
// hearings, a secretary sees every case but no document bodies (nothing on
// this page reads a document).

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "dash_title") };
}

const FINISHED = ["won", "lost", "closed"];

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

export default async function DashboardPage() {
  const actor = await requireActor();
  const lang = await getLang();

  const [cases, hearings, deadlines] = await Promise.all([
    casesFor(actor),
    agenda(actor, 365),
    upcomingDeadlines(actor),
  ]);

  const openCases = cases.filter((row) => !FINISHED.includes(row.status));
  const nextHearings = hearings.slice(0, 3);
  const dueSoon = deadlines.filter((row) => row.days_left <= 7);

  const sub =
    actor.role === "lawyer"
      ? t(lang, "dash_sub_lawyer")
      : actor.role === "secretary"
        ? t(lang, "dash_sub_secretary")
        : t(lang, "dash_sub_owner");

  return (
    <>
      <PageHead title={t(lang, "dash_title")} sub={sub}>
        <a className="btn ghost" href="/cases">
          {t(lang, "all_cases")}
        </a>
        {actor.role === "owner" ? (
          <a className="btn" href="/cases/new">
            {t(lang, "open_case")}
          </a>
        ) : null}
      </PageHead>

      <div className="stats">
        <a className="stat" href="/cases">
          <span className="k n">{cases.length}</span>
          <span className="l">{t(lang, "dash_stat_cases")}</span>
        </a>
        <a className="stat" href="/cases">
          <span className="k n">{openCases.length}</span>
          <span className="l">{t(lang, "dash_stat_open")}</span>
        </a>
        <a className="stat" href="/deadlines">
          <span className="k n">{dueSoon.length}</span>
          <span className="l">{t(lang, "dash_stat_week")}</span>
        </a>
      </div>

      <div className="grid">
        <div className="col-main">
          <div className="card">
            <div className="card-head">
              <h2>{t(lang, "dash_next_hearings")}</h2>
              <a className="more" href="/hearings">
                {t(lang, "nav_agenda")} ←
              </a>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>{t(lang, "th_when")}</th>
                  <th>{t(lang, "th_case")}</th>
                  <th>{t(lang, "th_client")}</th>
                  <th>{t(lang, "th_court")}</th>
                  <th>{t(lang, "th_lawyers")}</th>
                </tr>
              </thead>
              <tbody>
                {nextHearings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      {t(lang, "dash_no_hearings")}
                    </td>
                  </tr>
                ) : null}
                {nextHearings.map((row) => (
                  <tr key={row.id}>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-side">
          <div className="card">
            <div className="card-head">
              <h2>{t(lang, "dash_due_week")}</h2>
              <a className="more" href="/deadlines">
                {t(lang, "nav_deadlines")} ←
              </a>
            </div>
            <table className="table tight">
              <thead>
                <tr>
                  <th>{t(lang, "th_due")}</th>
                  <th>{t(lang, "th_case")}</th>
                  <th>{t(lang, "th_left")}</th>
                </tr>
              </thead>
              <tbody>
                {dueSoon.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="empty">
                      {t(lang, "dash_none_week")}
                    </td>
                  </tr>
                ) : null}
                {dueSoon.slice(0, 6).map((row) => (
                  <tr key={row.id}>
                    <td>
                      <b>
                        <D lang={lang} value={row.due_date} />
                      </b>
                      <div className="sub">
                        <StatusBadge lang={lang} status={row.status} />
                      </div>
                    </td>
                    <td>
                      <a className="case-no n" href={`/cases/${row.case_id}`}>
                        {row.case_no}
                      </a>
                      <div className="sub">{row.client_name}</div>
                    </td>
                    <td>
                      <DaysLeft lang={lang} days={row.days_left} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {dueSoon.length > 6 ? (
              <a className="more" href="/deadlines">
                {t(lang, "dash_more_due")} ←
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
