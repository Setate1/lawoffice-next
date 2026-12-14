import type { Metadata } from "next";

import { updateRuleAction } from "@/app/actions";
import { D, Forbidden, PageHead, rowStyle } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { codeLabel, detailText, label, t } from "@/lib/i18n";
import { auditRows, rules } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "rules_title") };
}

export default async function RulesPage() {
  const actor = await requireActor();
  const lang = await getLang();
  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", t(lang, "role_owner"))} />;
  }

  const [rows, recent] = await Promise.all([rules(), auditRows(8, null, null, "RULE_UPDATED")]);

  return (
    <>
      <PageHead title={t(lang, "rules_title")} sub={t(lang, "rules_sub")} />

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>{t(lang, "th_rule")}</th>
              <th>{t(lang, "th_description")}</th>
              <th>{t(lang, "time_allowed")}</th>
              <th>{t(lang, "change")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((rule, index) => (
              <tr key={rule.id} style={rowStyle(index)}>
                <td className="nowrap">
                  <b className={lang === "ar" ? undefined : "mono n"}>{codeLabel(lang, rule.code, "rule")}</b>
                  <div className="sub">
                    {label(lang, rule.trigger_type, "tr")} · {t(lang, "updated")}{" "}
                    <D lang={lang} value={rule.updated_at} />
                  </div>
                </td>
                <td>{rule.description}</td>
                <td className="nowrap">
                  <b>
                    <span className="n">{rule.days}</span> {label(lang, rule.unit, "unit")}
                  </b>
                </td>
                <td className="right">
                  <form action={updateRuleAction} className="inline rule-form">
                    <input type="hidden" name="rule_id" value={rule.id} />
                    <input className="num n" type="number" name="Days" defaultValue={rule.days} min={1} max={365} />
                    <select name="Unit" defaultValue={rule.unit}>
                      <option value="days">{t(lang, "unit_days")}</option>
                      <option value="weeks">{t(lang, "unit_weeks")}</option>
                    </select>
                    <button className="btn tiny" type="submit">
                      {t(lang, "save")}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>{t(lang, "recent_changes")}</h2>
          <span className="muted small">{t(lang, "from_audit")}</span>
        </div>
        <ul className="trail trail-wide">
          {recent.length === 0 ? <li className="empty">{t(lang, "no_changes")}</li> : null}
          {recent.map((row) => (
            <li key={row.id}>
              <span className="t">
                <D lang={lang} value={row.at} fmt="d M Y H:i" />
              </span>{" "}
              <b className="n">{row.username}</b> <span className="muted">{detailText(lang, row.detail)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
