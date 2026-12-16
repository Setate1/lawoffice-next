import type { Metadata } from "next";

import { scanCheckAction } from "@/app/actions";
import { Forbidden, PageHead } from "@/components/ui";
import { requireActor } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/request";
import { rememberedModel, scanConfigured } from "@/lib/scan";

// One page that answers the only two questions a failed scan raises: is the key
// there, and can this key call a model that answers? Without it, "no result" is
// a dead end for everybody.

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: lang === "ar" ? "فحص المسح" : "Scan check" };
}

const TEXT = {
  ar: {
    title: "فحص المسح",
    sub: "بيفحص مفتاح جوجل ويسأل الموديل سؤال واحد، ويقول لك بالحرف إيه اللي رجع.",
    keyOn: "المفتاح موجود على السيرفر.",
    keyOff: "مفيش مفتاح. لازم GEMINI_API_KEY في Vercel، وبعدها Redeploy.",
    pinned: "الموديل المثبّت",
    none: "مفيش (التطبيق بيختار لوحده)",
    remembered: "آخر موديل رد",
    never: "لسه مفيش",
    run: "افحص دلوقتي",
    hint: "الفحص بيبعت سؤال نصي صغير للموديل، مش صورة. لو رجع 200 يبقى الموديل والمفتاح سليمين، والمشكلة في حاجة تانية.",
  },
  en: {
    title: "Scan check",
    sub: "Checks the Google key and asks one model one question, and shows exactly what came back.",
    keyOn: "The key is on the server.",
    keyOff: "No key. GEMINI_API_KEY must be in Vercel, then redeploy.",
    pinned: "Pinned model",
    none: "none (the app chooses)",
    remembered: "Last model that answered",
    never: "none yet",
    run: "Run the check",
    hint: "The check sends one small text question to the model, not a picture. A 200 means the key and the model id are fine, and the fault is somewhere else.",
  },
};

export default async function ScanCheckPage() {
  const actor = await requireActor();
  const lang = await getLang();
  if (actor.role !== "owner") {
    return <Forbidden lang={lang} needed={t(lang, "deny_page").replace("{roles}", "owner")} />;
  }
  const s = TEXT[lang];
  const configured = scanConfigured();

  return (
    <>
      <div className="crumbs">
        <a href="/admin">{lang === "ar" ? "الإدارة" : "Admin"}</a> <span>/</span> <span>{s.title}</span>
      </div>
      <PageHead title={s.title} sub={s.sub} />

      <section className="card">
        <div className="card-head">
          <h2>{lang === "ar" ? "الحالة" : "State"}</h2>
        </div>
        <div className="card-form">
          <p className={configured ? "rule-line" : "rule-line warn"}>
            {configured ? s.keyOn : s.keyOff}
          </p>
          <p className="muted small">
            {s.pinned}: <b className="n">{process.env.GEMINI_MODEL || s.none}</b>
          </p>
          <p className="muted small">
            {s.remembered}: <b className="n">{rememberedModel() ?? s.never}</b>
          </p>
          <form action={scanCheckAction}>
            <button className="btn" type="submit">
              {s.run}
            </button>
          </form>
          <p className="muted small" style={{ marginTop: 12 }}>
            {s.hint}
          </p>
        </div>
      </section>
    </>
  );
}
