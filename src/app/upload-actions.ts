"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { canEditCase, getActor } from "@/lib/auth";
import { decodeFlashBox, encodeFlashBox, FLASH_COOKIE, type FlashKind } from "@/lib/flash";
import { addFileVersion, allowedType, createDocumentWithPhoto, MAX_FILE_BYTES, uploadToCase } from "@/lib/files";
import { getDocument } from "@/lib/queries";

// Uploads live in their own action file: they read a File out of the form
// instead of text, and they are the only actions that touch document_files.

async function note(kind: FlashKind, message: string): Promise<void> {
  const jar = await cookies();
  const existing = decodeFlashBox(jar.get(FLASH_COOKIE)?.value);
  const box = { id: randomUUID(), items: [...(existing?.items ?? []), { kind, text: message }] };
  jar.set(FLASH_COOKIE, encodeFlashBox(box), { path: "/", httpOnly: true, sameSite: "lax" });
}

function tooBig(): string {
  return `الملف أكبر من الحد المسموح (${Math.round(MAX_FILE_BYTES / (1024 * 1024))} ميجابايت).`;
}

function wrongType(): string {
  return "النوع غير مسموح. المسموح: PDF أو صورة أو ملف نصي.";
}

/** A file onto a case, from the case page. */
export async function uploadToCaseAction(formData: FormData): Promise<void> {
  const actor = await getActor();
  if (!actor) redirect("/login");

  const caseId = Number(formData.get("caseId"));
  if (!Number.isInteger(caseId) || caseId <= 0) redirect("/cases");
  if (!(await canEditCase(actor, caseId))) redirect(`/cases/${caseId}`);

  const file = formData.get("File");
  if (!(file instanceof File) || file.size === 0) {
    await note("error", "اختر ملفًا أولًا.");
    redirect(`/cases/${caseId}`);
  }
  if (file.size > MAX_FILE_BYTES) {
    await note("error", tooBig());
    redirect(`/cases/${caseId}`);
  }
  const mime = file.type || "application/octet-stream";
  if (!allowedType(mime)) {
    await note("error", wrongType());
    redirect(`/cases/${caseId}`);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const noteText = String(formData.get("Note") ?? "").trim();
  const title = String(formData.get("Title") ?? "").trim();

  const saved = await uploadToCase(
    caseId,
    title,
    file.name.slice(0, 200),
    mime,
    bytes,
    noteText.length > 0 ? noteText.slice(0, 200) : `رفع ملف: ${file.name}`.slice(0, 200),
    actor,
  );

  await note("ok", `تم رفع الملف: ${file.name}`);
  redirect(`/documents/${saved.documentId}?v=${saved.version}&new=1`);
}

/** A file as a new version of an existing document, from the document page. */
export async function uploadVersionAction(formData: FormData): Promise<void> {
  const actor = await getActor();
  if (!actor) redirect("/login");

  const documentId = Number(formData.get("documentId"));
  const doc = Number.isInteger(documentId) && documentId > 0 ? await getDocument(documentId) : null;
  if (!doc) redirect("/cases");
  if (!(await canEditCase(actor, doc.case_id))) redirect(`/documents/${doc.id}`);

  const file = formData.get("File");
  if (!(file instanceof File) || file.size === 0) {
    await note("error", "اختر ملفًا أولًا.");
    redirect(`/documents/${doc.id}`);
  }
  if (file.size > MAX_FILE_BYTES) {
    await note("error", tooBig());
    redirect(`/documents/${doc.id}`);
  }
  const mime = file.type || "application/octet-stream";
  if (!allowedType(mime)) {
    await note("error", wrongType());
    redirect(`/documents/${doc.id}`);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const noteText = String(formData.get("Note") ?? "").trim();

  const version = await addFileVersion(
    doc.id,
    file.name.slice(0, 200),
    mime,
    bytes,
    noteText.length > 0 ? noteText.slice(0, 200) : `رفع ملف: ${file.name}`.slice(0, 200),
    actor,
  );

  await note("ok", `تم رفع الملف: ${file.name}`);
  redirect(`/documents/${doc.id}?v=${version}&new=1`);
}

/** Save what the camera read: the corrected text plus the photograph itself. */
export async function saveScanAction(formData: FormData): Promise<void> {
  const actor = await getActor();
  if (!actor) redirect("/login");

  const caseId = Number(formData.get("caseId"));
  if (!Number.isInteger(caseId) || caseId <= 0) redirect("/cases");
  if (!(await canEditCase(actor, caseId))) redirect(`/cases/${caseId}`);

  const file = formData.get("File");
  if (!(file instanceof File) || file.size === 0) {
    await note("error", "الملف مش موجود. جرّب تصوّر الورقة تاني.");
    redirect(`/cases/${caseId}/scan`);
  }
  if (file.size > MAX_FILE_BYTES) {
    await note("error", tooBig());
    redirect(`/cases/${caseId}/scan`);
  }
  const mime = file.type || "image/jpeg";
  if (!allowedType(mime)) {
    await note("error", wrongType());
    redirect(`/cases/${caseId}/scan`);
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const title = String(formData.get("Title") ?? "").trim();
  const body = String(formData.get("Body") ?? "");
  const noteText = String(formData.get("Note") ?? "").trim();

  const saved = await createDocumentWithPhoto(
    caseId,
    title,
    body,
    noteText.length > 0 ? noteText.slice(0, 200) : "مقروء من صورة".slice(0, 200),
    file.name.slice(0, 200),
    mime,
    bytes,
    actor,
  );

  await note("ok", "تم حفظ الورقة على القضية.");
  redirect(`/documents/${saved.documentId}?v=${saved.version}&new=1`);
}
