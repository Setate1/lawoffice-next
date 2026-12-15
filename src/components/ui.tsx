import type { CSSProperties, ReactNode } from "react";

import { direction, formatDate, isRtl, label, t, type Lang } from "@/lib/i18n";
import { FlashClear } from "./flash-clear";
import type { FlashBox } from "@/lib/flash";

/** A date or time in its own island, so an Arabic sentence never reorders it.
 *
 *  The island keeps the page's own direction for anything that carries an
 *  Arabic month name. Forcing `direction: ltr` on "17 ديسمبر 2026" is what put
 *  the month in front of the day: an LTR run lays the digits down first and
 *  the Arabic word after them, so the date read as month-year-day. A value
 *  with no Arabic letters in it (a time, a bare date, a case number) still
 *  reads left to right, which is what it is. The isolation itself comes from
 *  the `.n` class and is unchanged. */
export function D({
  lang,
  value,
  fmt = "d M Y",
}: {
  lang: Lang;
  value: string | null | undefined;
  fmt?: string;
}) {
  if (!value) return <>—</>;
  const text = formatDate(lang, value, fmt);
  const arabicMonth = /[\u0600-\u06FF]/.test(text);
  return (
    <span className="n" style={arabicMonth ? { direction: "inherit" } : undefined}>
      {text}
    </span>
  );
}

/** A number in an LTR island. */
export function Num({ children }: { children: ReactNode }) {
  if (children === null || children === undefined || children === "") return <>—</>;
  return <span className="n">{children}</span>;
}

export function Banner({ flash }: { flash: { kind: string; text: string } }) {
  return <div className={`banner ${flash.kind}`}>{flash.text}</div>;
}

/** The one-shot banners for this page, plus the little client that clears them. */
export function Flashes({ box }: { box: FlashBox | null }) {
  if (!box || box.items.length === 0) return null;
  return (
    <>
      {box.items.map((flash, index) => (
        <Banner key={index} flash={flash} />
      ))}
      <FlashClear id={box.id} />
    </>
  );
}

export function StatusBadge({ lang, status }: { lang: Lang; status: string }) {
  return <span className={`badge st-${status}`}>{label(lang, status, "st")}</span>;
}

export function RoleBadge({ lang, role }: { lang: Lang; role: string }) {
  return <span className={`role ${role}`}>{label(lang, role, "role")}</span>;
}

export function PageHead({
  title,
  sub,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub ? <p className="muted">{sub}</p> : null}
      </div>
      {children ? <div className="head-tools">{children}</div> : null}
    </div>
  );
}

/** The 403 card: the check ran on the server, and the attempt is in the log. */
export function Forbidden({ lang, needed }: { lang: Lang; needed?: string | null }) {
  return (
    <div className="card error-card">
      <h1>{t(lang, "forbidden_title")}</h1>
      <p>{t(lang, "forbidden_body")}</p>
      {needed ? (
        <p className="rule-line">
          {t(lang, "forbidden_rule_label")} <b>{needed}</b>
        </p>
      ) : null}
      <p className="muted">{t(lang, "forbidden_note")}</p>
      <a className="btn" href="/">
        {t(lang, "back")}
      </a>
    </div>
  );
}

/** The row-stagger delay the stylesheet reads as --i. */
export function rowStyle(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}

export function htmlProps(lang: Lang) {
  return { lang, dir: direction(lang) };
}

export { isRtl };
