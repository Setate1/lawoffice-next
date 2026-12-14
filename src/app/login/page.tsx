import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { loginAction } from "@/app/actions";
import { Flashes } from "@/components/ui";
import { getActor } from "@/lib/auth";
import { isRtl, t } from "@/lib/i18n";
import { countUsers } from "@/lib/queries";
import { getLang, readFlashes } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "login_title") };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const actor = await getActor();
  if (actor) redirect("/");

  const lang = await getLang();
  const params = await searchParams;
  const next = params.next ?? "";
  const flashes = await readFlashes();
  const hasUsers = (await countUsers()) > 0;
  const target = isRtl(lang) ? "en" : "ar";

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-head">
          <h1 className="login-title">{t(lang, "login_sub")}</h1>
          <a className="lang-toggle" href={`/lang/${target}/?next=/login/`}>
            {t(lang, "switch_to")}
          </a>
        </div>
        <Flashes box={flashes} />
        <form action={loginAction}>
          <input type="hidden" name="next" value={next} />
          <label className="field">
            {t(lang, "username")}
            <input type="text" name="Username" autoComplete="username" />
          </label>
          <label className="field">
            {t(lang, "password")}
            <input type="password" name="Password" autoComplete="current-password" />
          </label>
          <button className="btn wide" type="submit">
            {t(lang, "sign_in")}
          </button>
        </form>
        {!hasUsers ? <div className="empty login-empty">{t(lang, "initial_setup_notice")}</div> : null}
      </div>
    </div>
  );
}
