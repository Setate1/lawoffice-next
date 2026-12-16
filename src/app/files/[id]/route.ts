import { NextResponse } from "next/server";

import { canOpenDocuments, requireActor } from "@/lib/auth";
import { fileForDownload } from "@/lib/files";

// The bytes of an uploaded file. The check is the same one the document page
// makes: the secretary sees names and dates but never a document, so she gets
// a 403 here too, and a lawyer who is not on the case gets the same.

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const fileId = Number(id);
  if (!Number.isInteger(fileId) || fileId <= 0) {
    return new NextResponse("Not found", { status: 404 });
  }

  const file = await fileForDownload(fileId);
  if (!file) return new NextResponse("Not found", { status: 404 });
  if (!(await canOpenDocuments(actor, file.case_id))) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  // inline so a browser shows it (the viewer page, a new tab); download=1 when
  // the person asks to keep a copy.
  const download = new URL(request.url).searchParams.get("download") === "1";
  const body = new Uint8Array(file.bytes);
  return new NextResponse(body, {
    headers: {
      "Content-Type": file.mime_type,
      "Content-Length": String(file.bytes.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
