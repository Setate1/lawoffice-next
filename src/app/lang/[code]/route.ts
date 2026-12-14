import type { NextRequest } from "next/server";

import { redirectTo } from "@/lib/redirect";

// The Arabic/English switch. The choice is a cookie for thirty days, and the
// reader goes back to the page they were on.
export async function GET(request: NextRequest, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const chosen = code === "en" ? "en" : "ar";
  const url = new URL(request.url);

  let next = url.searchParams.get("next") ?? "";
  if (!next) {
    const referer = request.headers.get("referer");
    if (referer) {
      try {
        const from = new URL(referer);
        if (from.host === url.host) next = `${from.pathname}${from.search}`;
      } catch {
        // A malformed referer just means "go home".
      }
    }
  }
  if (!next.startsWith("/") || next.startsWith("//")) next = "/";

  const response = redirectTo(next);
  response.cookies.set("lang", chosen, {
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    sameSite: "lax",
    httpOnly: false,
  });
  return response;
}
