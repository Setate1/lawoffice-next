import type { Metadata } from "next";
import type { ReactNode } from "react";

import { TopBar } from "@/components/shell";
import { Flashes } from "@/components/ui";
import { getActor } from "@/lib/auth";
import { direction, t } from "@/lib/i18n";
import { getLang, getPath, readFlashes } from "@/lib/request";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  const suffix = t(lang, "login_sub");
  return {
    title: { default: `${t(lang, "app_title")} · ${suffix}`, template: `%s · ${suffix}` },
    description: t(lang, "app_title"),
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await getLang();
  const actor = await getActor();
  const flashes = await readFlashes();
  const path = await getPath();

  return (
    <html lang={lang} dir={direction(lang)}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="stylesheet" href="/fonts.css" />
        <link rel="stylesheet" href="/style.css" />
        <script src="/app.js" defer />
      </head>
      <body className={`lang-${lang}`}>
        {/* fixed background overlays sit behind content but above the body canvas */}
        <div className="ground-glow" aria-hidden="true" />
        <div className="ground-sweep" aria-hidden="true" />
        {actor ? <TopBar lang={lang} actor={actor} path={path} /> : null}
        <main className="wrap">
          {actor ? <Flashes box={flashes} /> : null}
          {children}
        </main>
        <footer className="wrap foot">{t(lang, "footer")}</footer>
      </body>
    </html>
  );
}
