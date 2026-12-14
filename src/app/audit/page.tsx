import type { Metadata } from "next";

import { D, Forbidden } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { codeLabel, detailText, t } from "@/lib/i18n";
import { auditActions, auditRows } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "audit_title") };
}

const ENTITIES = ["case", "document", "hearing", "deadline", "deadline_rule", "user", "client"];

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; entity?: string }>;
}) {
  const actor = await requireActor();
  const lang = await getLang();
  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", t(lang, "role_owner"))} />;
  }

  const query = await searchParams;
  const action = (query.action ?? "").trim();
  const entity = (query.entity ?? "").trim();

  const [rows, actions] = await Promise.all([
    auditRows(300, entity.length > 0 ? entity : null, null, action.length > 0 ? action : null),
    auditActions(),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t(lang, "audit_title")}</h1>
          <p className="muted">{t(lang, "audit_sub")}</p>
        </div>
        <form className="search" method="get" action="/audit">
          <select name="action" defaultValue={action}>
            <option value="">{t(lang, "all_actions")}</option>
            {actions.map((code) => (
              <option key={code} value={code}>
                {codeLabel(lang, code, "act")}
              </option>
            ))}
          </select>
          <select name="entity" defaultValue={entity}>
            <option value="">{t(lang, "all_entities")}</option>
            {ENTITIES.map((code) => (
              <option key={code} value={code}>
                {codeLabel(lang, code, "entity")}
              </option>
            ))}
          </select>
          <button className="btn ghost" type="submit">
            {t(lang, "filter")}
          </button>
        </form>
      </div>

      <div className="card">
        <table className="table tight mono-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t(lang, "th_time")}</th>
              <th>{t(lang, "th_user")}</th>
              <th>{t(lang, "th_action")}</th>
              <th>{t(lang, "th_entity")}</th>
              <th>{t(lang, "th_detail")}</th>
              <th>{t(lang, "th_ip")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="empty">
                  {t(lang, "nothing_logged")}
                </td>
              </tr>
            ) : null}
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="muted n">{row.id}</td>
                <td className="nowrap">
                  <D lang={lang} value={row.at} fmt="d M Y H:i:s" />
                </td>
                <td>
                  <b className="n">{row.username}</b>
                </td>
                <td>
                  <span className={`badge act${lang === "ar" ? " ar" : ""}`}>{codeLabel(lang, row.action, "act")}</span>
                </td>
                <td className="small">
                  {row.entity ? (
                    <>
                      <span className={lang === "ar" ? undefined : "n"}>{codeLabel(lang, row.entity, "entity")}</span>
                      {row.entity_id !== null ? <span className="n"> #{row.entity_id}</span> : null}
                    </>
                  ) : (
                    <>—</>
                  )}
                </td>
                <td className="small">{detailText(lang, row.detail)}</td>
                <td className="small muted n">{row.ip && row.ip.length > 0 ? row.ip : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
