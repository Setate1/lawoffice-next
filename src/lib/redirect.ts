import { NextResponse } from "next/server";

/**
 * A redirect whose Location stays on whatever host the reader used. Building it
 * from an absolute URL would pin the redirect to the host the server believes it
 * is on, which is not always the host in the address bar.
 */
export function redirectTo(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { location: path } });
}
