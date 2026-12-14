import "server-only";

import { cookies, headers } from "next/headers";

import { decodeFlashBox, FLASH_COOKIE, type FlashBox } from "./flash";
import { DEFAULT_LANG, isLang, type Lang } from "./i18n";

/** The language for this request: the cookie the switch writes, else Arabic. */
export async function getLang(): Promise<Lang> {
  const h = await headers();
  const fromMiddleware = h.get("x-law-lang");
  if (isLang(fromMiddleware)) return fromMiddleware;
  const jar = await cookies();
  const raw = jar.get("lang")?.value;
  return isLang(raw) ? raw : DEFAULT_LANG;
}

/** The one-shot banners waiting for this page, if any. */
export async function readFlashes(): Promise<FlashBox | null> {
  const jar = await cookies();
  return decodeFlashBox(jar.get(FLASH_COOKIE)?.value);
}

/** The current address, used for the language switch and the "on" nav state. */
export async function getPath(): Promise<string> {
  const h = await headers();
  const path = h.get("x-law-path") ?? "/";
  return path.startsWith("/") ? path : "/";
}

export { FLASH_COOKIE };
