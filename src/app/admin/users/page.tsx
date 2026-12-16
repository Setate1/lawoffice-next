import type { Metadata } from "next";

import { changeOwnPasswordAction, createUserAction, toggleUserAction } from "@/app/actions";
import { D, Forbidden, PageHead, RoleBadge, rowStyle } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usersList } from "@/lib/queries";
import { getLang } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "users_title") };
}

const ROLES = [
  ["owner", "role_owner"],
  ["lawyer", "role_lawyer"],
  ["secretary", "role_secretary"],
] as const;

export default async function UsersPage() {
  const actor = await requireActor();
  const lang = await getLang();
  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", t(lang, "role_owner"))} />;
  }

  const rows = await usersList();

  return (
    <>
      <PageHead title={t(lang, "users_title")} sub={t(lang, "users_sub")} />
      <div className="grid">
        <div className="col-main">
          <div className="card">
            {rows.length === 0 ? (
              <div className="empty">{t(lang, "no_users")}</div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>{t(lang, "th_name")}</th>
                    <th>{t(lang, "th_username")}</th>
                    <th>{t(lang, "role")}</th>
                    <th>{t(lang, "th_since")}</th>
                    <th>{t(lang, "th_state")}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((user, index) => (
                    <tr key={user.id} style={rowStyle(index)}>
                      <td>
                        <b>{user.full_name}</b>
                      </td>
                      <td className="mono n">{user.username}</td>
                      <td>
                        <RoleBadge lang={lang} role={user.role} />
                      </td>
                      <td className="small">
                        <D lang={lang} value={user.created_at} />
                      </td>
                      <td>
                        {user.is_active ? (
                          <span className="badge st-won">{t(lang, "active")}</span>
                        ) : (
                          <span className="badge st-closed">{t(lang, "disabled")}</span>
                        )}
                      </td>
                      <td className="right">
                        <form action={toggleUserAction} className="inline">
                          <input type="hidden" name="user_id" value={user.id} />
                          <button className="btn tiny ghost" type="submit">
                            {user.is_active ? t(lang, "disable") : t(lang, "enable")}
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div className="col-side">
          <section className="card">
            <div className="card-head">
              <h2>{t(lang, "my_password")}</h2>
            </div>
            <form action={changeOwnPasswordAction} className="card-form">
              <label className="field">
                {t(lang, "current_password")}
                <input type="password" name="CurrentPassword" autoComplete="current-password" required />
              </label>
              <label className="field">
                {t(lang, "new_password")}
                <input type="password" name="NewPassword" minLength={8} autoComplete="new-password" required />
              </label>
              <label className="field">
                {t(lang, "confirm_password")}
                <input type="password" name="ConfirmPassword" minLength={8} autoComplete="new-password" required />
              </label>
              <button className="btn" type="submit">
                {t(lang, "change_password")}
              </button>
            </form>
          </section>
          <section className="card">
            <div className="card-head">
              <h2>{t(lang, "add_user")}</h2>
            </div>
            <form action={createUserAction} className="card-form">
              <label className="field">
                {t(lang, "th_username")}
                <input type="text" name="Username" maxLength={50} required />
              </label>
              <label className="field">
                {t(lang, "full_name")}
                <input type="text" name="FullName" maxLength={120} required />
              </label>
              <label className="field">
                {t(lang, "role")}
                <select name="Role" defaultValue="lawyer">
                  {ROLES.map(([value, key]) => (
                    <option key={value} value={value}>
                      {t(lang, key)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t(lang, "password")}
                <input type="password" name="Password" minLength={8} required />
              </label>
              <button className="btn" type="submit">
                {t(lang, "create_user")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
