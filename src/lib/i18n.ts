import { AR, DAYS_AR, EN, MONTHS_AR } from "./i18n-strings";

export type Lang = "ar" | "en";
export const LANGS: Lang[] = ["ar", "en"];
export const DEFAULT_LANG: Lang = "ar";

export function isLang(value: string | null | undefined): value is Lang {
  return value === "ar" || value === "en";
}

export function table(lang: Lang): Record<string, string> {
  return lang === "ar" ? AR : EN;
}

export function isRtl(lang: Lang): boolean {
  return lang === "ar";
}

export function direction(lang: Lang): "rtl" | "ltr" {
  return isRtl(lang) ? "rtl" : "ltr";
}

/** The text for a key, with the English table as the fallback. */
export function t(lang: Lang, key: string): string {
  const current = table(lang);
  if (current[key] !== undefined) return current[key];
  if (EN[key] !== undefined) return EN[key];
  return key;
}

/** t(lang, "booked", { when, court }) fills {when} and {court}. */
export function tArgs(
  lang: Lang,
  key: string,
  args: Record<string, string | number | null | undefined>,
): string {
  let text = t(lang, key);
  for (const [name, value] of Object.entries(args)) {
    text = text.split("{" + name + "}").join(value === null || value === undefined ? "" : String(value));
  }
  return text;
}

/** A stored enum value ("won") with the label for the current language. */
export function label(lang: Lang, value: string | null | undefined, kind: string): string {
  return t(lang, `${kind}_${value ?? ""}`);
}

/**
 * A code that lives in the database (an audit action, an entity name, a rule
 * code) with the label the reader should see. English shows the stored code
 * exactly as before; Arabic shows its label and falls back to the code itself
 * when a code has no label yet. Only the label changes: the value sent to the
 * database and compared in the filters is never touched.
 */
export function codeLabel(lang: Lang, code: string | null | undefined, kind: string): string {
  if (!code) return "";
  if (!isRtl(lang)) return code;
  const text = table(lang)[`${kind}_${code}`];
  return text !== undefined ? text : code;
}

export function actionLabel(lang: Lang, code: string | null | undefined): string {
  return codeLabel(lang, code, "act");
}

export function entityLabel(lang: Lang, code: string | null | undefined): string {
  return codeLabel(lang, code, "entity");
}

export function ruleLabel(lang: Lang, code: string | null | undefined): string {
  return codeLabel(lang, code, "rule");
}

// ---------------------------------------------------------------------------
// Dates. The interface is Arabic but the digits stay Latin and the order stays
// the same: "29 ديسمبر 2026". Same tokens as the Razor views used:
// D weekday, d day, M month, Y year, H hour, i minute, s second.
// ---------------------------------------------------------------------------
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parts(value: string): { y: number; m: number; d: number; H: number; i: number; s: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
    H: Number(match[4] ?? 0),
    i: Number(match[5] ?? 0),
    s: Number(match[6] ?? 0),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function formatDate(lang: Lang, value: string | null | undefined, fmt = "d M Y"): string {
  if (!value) return "—";
  const p = parts(value);
  if (!p) return value;
  // Weekday from the calendar date, computed without a timezone in play.
  const weekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  let out = "";
  for (const ch of fmt) {
    switch (ch) {
      case "D":
        out += isRtl(lang) ? DAYS_AR[DAYS_EN[weekday]] ?? DAYS_EN[weekday] : DAYS_EN[weekday];
        break;
      case "d":
        out += pad(p.d);
        break;
      case "M":
        out += isRtl(lang) ? MONTHS_AR[MONTHS_EN[p.m - 1]] ?? MONTHS_EN[p.m - 1] : MONTHS_EN[p.m - 1];
        break;
      case "Y":
        out += String(p.y);
        break;
      case "H":
        out += pad(p.H);
        break;
      case "i":
        out += pad(p.i);
        break;
      case "s":
        out += pad(p.s);
        break;
      default:
        out += ch;
    }
  }
  return out;
}

/** "2026-12-16 09:30:00" -> "2026-12-16T09:30" for a datetime-local input. */
export function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const p = parts(value);
  if (!p) return "";
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.H)}:${pad(p.i)}`;
}

/** Just the clock part of a timestamp: "09:30". */
export function clockOf(value: string | null | undefined): string {
  const p = parts(value ?? "");
  if (!p) return "";
  return `${pad(p.H)}:${pad(p.i)}`;
}

/** Today's date in office time (Cairo), as YYYY-MM-DD. */
export function todayInOffice(): string {
  const now = new Date();
  const cairo = new Date(now.toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  return `${cairo.getFullYear()}-${pad(cairo.getMonth() + 1)}-${pad(cairo.getDate())}`;
}

// ---------------------------------------------------------------------------
// Audit detail lines are stored in English; the Arabic page shows them in
// Arabic. The stored text is never changed. This mirrors I18n.DetailText.
// ---------------------------------------------------------------------------
const EVENT_WORDS: Record<string, string> = {
  judgment: "حكم",
  notification: "إعلان",
  filing: "رفع الدعوى",
};

let ruleCodePattern: RegExp | null | undefined;

function ruleCodes(): RegExp | null {
  if (ruleCodePattern !== undefined) return ruleCodePattern;
  const codes = Object.keys(AR)
    .filter((k) => k.startsWith("rule_"))
    .map((k) => k.slice(5))
    .sort((a, b) => b.length - a.length);
  ruleCodePattern = codes.length === 0 ? null : new RegExp(`\\b(${codes.join("|")})\\b`, "g");
  return ruleCodePattern;
}

export function detailText(lang: Lang, text: string | null | undefined): string {
  if (!text) return "—";
  if (!isRtl(lang)) return text;

  let out = text;
  if (out === "signed in") out = "تسجيل دخول";
  else if (out === "signed out") out = "تسجيل خروج";

  out = out.replace(
    /^(judgment|notification|filing) on (\S+): /,
    (_m, kind: string, date: string) => `${EVENT_WORDS[kind] ?? kind} بتاريخ ${date}: `,
  );
  out = out.replace(/^version (\d+) \((\d+) chars, /, "النسخة $1 ($2 حرفًا، ");
  out = out.replace(/^case (\d+) at /, "القضية $1 بتاريخ ");
  out = out.replace(
    /(\w+) (\d{4}-\d\d-\d\d)\+(\d+)d = (\d{4}-\d\d-\d\d)/,
    "$1: $2 + $3 يومًا = $4",
  );
  out = out.split(" -> ").join(" ← ");
  out = out.split(" weeks").join(" أسبوع");
  out = out.split(" days").join(" يوم");
  out = out.split("username=").join("اسم المستخدم: ");
  out = out.split("(role ").join("(الدور ");
  out = out.replace(/\((deny_\w+)\)/g, (_m, key: string) => `(${t(lang, key)})`);
  out = out.split("active").join("مفعّل");
  out = out.split("disabled").join("موقوف");

  const codes = ruleCodes();
  if (codes) out = out.replace(codes, (m) => ruleLabel(lang, m));
  return out;
}
