"use client";

import { useEffect } from "react";

/**
 * The banner above was rendered from a cookie, so the cookie is spent. This
 * clears it once the page is on screen. It asks a route handler rather than a
 * server action: an action would re-render the page and take the banner with
 * it, and a request the router prefetches must never swallow a message before
 * the reader sees it.
 */
export function FlashClear({ id }: { id: string }) {
  useEffect(() => {
    const url = `/api/flash/clear?id=${encodeURIComponent(id)}`;
    void fetch(url, { method: "POST", keepalive: true });
  }, [id]);
  return null;
}
