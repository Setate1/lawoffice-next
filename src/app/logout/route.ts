import type { NextRequest } from "next/server";

import { clientIp, getActor, SESSION_COOKIE } from "@/lib/auth";
import { audit } from "@/lib/queries";
import { redirectTo } from "@/lib/redirect";

export async function GET(_request: NextRequest) {
  const actor = await getActor();
  if (actor) {
    await audit(actor, "LOGOUT", "user", actor.id, "signed out", await clientIp());
  }
  const response = redirectTo("/login");
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
