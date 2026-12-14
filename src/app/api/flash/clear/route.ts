import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { decodeFlashBox, FLASH_COOKIE } from "@/lib/flash";

/**
 * The page has shown its banner, so the cookie it came from is spent. This is a
 * route handler rather than a server action on purpose: a server action would
 * re-render the page, and the banner would vanish from under the reader.
 */
export async function POST(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const raw = request.cookies.get(FLASH_COOKIE)?.value;
  const box = decodeFlashBox(raw);
  const response = new NextResponse(null, { status: 204 });
  if (box && id.length > 0 && box.id === id) {
    response.cookies.delete(FLASH_COOKIE);
  }
  return response;
}
