import { NextResponse, type NextRequest } from "next/server";

// What every page needs before it runs: the address and the language, passed
// down as request headers so a page never has to work them out again.
const LANG_COOKIE = "lang";

export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  const { pathname, search } = request.nextUrl;
  headers.set("x-law-path", `${pathname}${search}`);

  const lang = request.cookies.get(LANG_COOKIE)?.value;
  headers.set("x-law-lang", lang === "en" ? "en" : "ar");

  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.svg|fonts.css|style.css|app.js|fonts/).*)"],
};
