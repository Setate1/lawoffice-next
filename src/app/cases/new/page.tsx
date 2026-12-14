import type { Metadata } from "next";

import { createCaseAction, createClientAction } from "@/app/actions";
import { Forbidden, PageHead } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { t, todayInOffice } from "@/lib/i18n";
import { clients, lawyers } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "new_case") };
}

const CASE_TYPES = [
  ["civil", "ct_civil"],
  ["commercial", "ct_commercial"],
  ["criminal", "ct_criminal"],
  ["family", "ct_family"],
  ["labour", "ct_labour"],
  ["administrative", "ct_administrative"],
] as const;

const CLIENT_KINDS = [
  ["person", "kind_person"],
  ["company", "kind_company"],
] as const;

export default async function NewCasePage() {
  const actor = await requireActor();
  const lang = await getLang();

  // The .NET build refuses this page for every role but the owner.
  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", t(lang, "role_owner"))} />;
  }

  const [clientRows, lawyerRows] = await Promise.all([clients(), lawyers()]);

  return (
    <>
      <div className="crumbs">
        <a href="/">{t(lang, "nav_cases")}</a> <span>/</span> {t(lang, "new_case")}
      </div>
      <PageHead title={t(lang, "new_case")} sub={t(lang, "new_case_sub")} />

      <div className="grid">
        <div className="col-main">
          <section className="card">
            <form action={createCaseAction} className="card-form">
              <div className="form-row">
                <label className="field">
                  {t(lang, "case_no")}
                  <input type="text" name="CaseNo" maxLength={40} required />
                </label>
                <label className="field wide">
                  {t(lang, "title")}
                  <input type="text" name="Title" maxLength={200} required />
                </label>
                <label className="field">
                  {t(lang, "client")}
                  <select name="ClientId" required defaultValue="0">
                    <option value="0">—</option>
                    {clientRows.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t(lang, "court")}
                  <input type="text" name="Court" maxLength={120} required />
                </label>
                <label className="field">
                  {t(lang, "th_type")}
                  <select name="CaseType" defaultValue="civil">
                    {CASE_TYPES.map(([value, key]) => (
                      <option key={value} value={value}>
                        {t(lang, key)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t(lang, "opened_on")}
                  <input type="date" name="OpenedOn" defaultValue={todayInOffice()} required />
                </label>
              </div>
              <div className="checkgroup">
                <div className="form-title">{t(lang, "lawyer_ids")}</div>
                <div>
                  {lawyerRows.map((lawyer) => (
                    <div key={lawyer.id}>
                      <label>
                        <input type="checkbox" name="LawyerIds" value={lawyer.id} /> {lawyer.full_name}
                      </label>
                    </div>
                  ))}
                </div>
              </div>
              <button className="btn" type="submit">
                {t(lang, "create_case")}
              </button>
            </form>
          </section>
        </div>
        <div className="col-side">
          <section className="card">
            <div className="card-head">
              <h2>{t(lang, "new_client")}</h2>
            </div>
            <form action={createClientAction} className="card-form">
              <label className="field">
                {t(lang, "name")}
                <input type="text" name="Name" maxLength={160} required />
              </label>
              <label className="field">
                {t(lang, "kind")}
                <select name="Kind" defaultValue="person">
                  {CLIENT_KINDS.map(([value, key]) => (
                    <option key={value} value={value}>
                      {t(lang, key)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t(lang, "phone")}
                <input type="text" name="Phone" maxLength={30} />
              </label>
              <label className="field">
                {t(lang, "address")}
                <input type="text" name="Address" maxLength={255} />
              </label>
              <button className="btn ghost" type="submit">
                {t(lang, "add_client")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
