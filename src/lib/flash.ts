// One-shot messages across a redirect, the same idea as Security/Flash.cs.
// They ride in a cookie the page reads and then clears, so a banner shows once
// and never again. The cookie carries an id so the page that displayed it can
// clear exactly its own message, and not one written by a later request.
export const FLASH_COOKIE = "law_flash";

export type FlashKind = "ok" | "error" | "warn";
export type Flash = { kind: FlashKind; text: string };
export type FlashBox = { id: string; items: Flash[] };

export function encodeFlashBox(box: FlashBox): string {
  return Buffer.from(JSON.stringify(box), "utf8").toString("base64url");
}

export function decodeFlashBox(raw: string | null | undefined): FlashBox | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null) return null;
    const box = parsed as { id?: unknown; items?: unknown };
    if (typeof box.id !== "string" || !Array.isArray(box.items)) return null;
    const items = box.items.filter((item): item is Flash => {
      if (typeof item !== "object" || item === null) return false;
      const candidate = item as { kind?: unknown; text?: unknown };
      return (
        (candidate.kind === "ok" || candidate.kind === "error" || candidate.kind === "warn") &&
        typeof candidate.text === "string"
      );
    });
    return { id: box.id, items: items.slice(-8) };
  } catch {
    return null;
  }
}
