import { NextResponse } from "next/server";

import { canEditCase, getActor } from "@/lib/auth";
import { allowedType, MAX_FILE_BYTES } from "@/lib/files";
import { readPaper, ScanError, scanConfigured } from "@/lib/scan";

// Reads a photographed paper. The browser sends the photo here, this route
// checks who is asking and whether they may edit that case, and only then does
// the photo go to the vision model. Nothing is saved here: the answer goes
// back to the form, and the person decides what to keep.

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const caseId = Number(form.get("caseId"));
  if (!Number.isInteger(caseId) || caseId <= 0) {
    return NextResponse.json({ error: "bad_case" }, { status: 400 });
  }
  if (!(await canEditCase(actor, caseId))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const file = form.get("File");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "no_file" }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: "too_big" }, { status: 413 });
  }
  const mimeType = file.type || "image/jpeg";
  if (!allowedType(mimeType)) {
    return NextResponse.json({ error: "bad_type" }, { status: 415 });
  }

  if (!scanConfigured()) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await readPaper(bytes, mimeType);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    // The reason travels back to the page as well as to the logs: a person
    // staring at "no result" cannot tell a quota from a bad key from a model
    // name that moved, and neither can we from a generic message.
    const failure = error instanceof ScanError ? error : new ScanError("request_failed", String(error));
    console.error("scan failed:", failure.reason, "|", failure.detail, "|", failure.model);
    return NextResponse.json(
      {
        error: "read_failed",
        reason: failure.reason,
        detail: failure.detail.slice(0, 200),
        model: failure.model,
      },
      { status: 502 },
    );
  }
}
