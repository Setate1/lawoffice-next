import { getLang } from "@/lib/request";
import { t } from "@/lib/i18n";

export default async function NotFound() {
  const lang = await getLang();
  return (
    <div className="card error-card">
      <h1>404</h1>
      <p>{t(lang, "no_cases")}</p>
      <a className="btn" href="/">
        {t(lang, "back")}
      </a>
    </div>
  );
}
