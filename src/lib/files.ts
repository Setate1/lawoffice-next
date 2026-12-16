import "server-only";

import { createHash } from "node:crypto";

import type { Actor } from "./auth";
import { one, q, tx } from "./db";
import { auditWith } from "./queries";

// Uploaded files: the bytes live in Postgres, beside the document versions
// they belong to. The rule the rest of the app already follows holds here too:
// a version is append-only, so an upload is always a NEW version, never a
// replacement of one that exists.

/** 8 MB. The table's CHECK is the same number, so the database agrees. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

export const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "text/plain",
];

export function allowedType(mime: string): boolean {
  return ALLOWED_TYPES.indexOf(mime) !== -1;
}

export type FileRow = {
  id: number;
  document_id: number;
  version_id: number;
  filename: string;
  mime_type: string;
  byte_size: number;
  created_at: string;
};

export type FileBytes = {
  filename: string;
  mime_type: string;
  bytes: Buffer;
  case_id: number;
  document_id: number;
};

/** Every file attached to a document, newest first. */
export async function filesForDocument(documentId: number): Promise<FileRow[]> {
  return q<FileRow>(
    `SELECT id, document_id, version_id, filename, mime_type, byte_size, created_at
       FROM document_files
      WHERE document_id = $1
      ORDER BY version_id DESC, id DESC`,
    [documentId],
  );
}

/** The file attached to one version, if that version was an upload. */
export async function fileForVersion(versionId: number): Promise<FileRow | null> {
  return one<FileRow>(
    `SELECT id, document_id, version_id, filename, mime_type, byte_size, created_at
       FROM document_files
      WHERE version_id = $1
      ORDER BY id DESC
      LIMIT 1`,
    [versionId],
  );
}

/** The bytes, plus the case they belong to so the route can check access. */
export async function fileForDownload(fileId: number): Promise<FileBytes | null> {
  const row = await one<{
    filename: string;
    mime_type: string;
    bytes: Buffer;
    case_id: number;
    document_id: number;
  }>(
    `SELECT f.filename, f.mime_type, f.bytes, d.case_id, f.document_id
       FROM document_files f JOIN documents d ON d.id = f.document_id
      WHERE f.id = $1`,
    [fileId],
  );
  return row ?? null;
}

/** Insert version n+1 that carries a file. Returns the new version number. */
export async function addFileVersion(
  documentId: number,
  filename: string,
  mimeType: string,
  bytes: Buffer,
  note: string | null,
  actor: Actor,
): Promise<number> {
  const digest = createHash("sha256").update(bytes).digest("hex");
  const body = `ملف مرفوع: ${filename} — ${mimeType}, ${Math.max(1, Math.round(bytes.length / 1024))} KB`;

  return tx(async (client) => {
    const last = (
      await client.query<{ version_no: number }>(
        `SELECT version_no FROM document_versions
          WHERE document_id = $1 ORDER BY version_no DESC LIMIT 1 FOR UPDATE`,
        [documentId],
      )
    ).rows[0];

    const next = (last?.version_no ?? 0) + 1;

    const inserted = await client.query<{ id: number }>(
      `INSERT INTO document_versions (document_id, version_no, body, note, sha256, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [documentId, next, body, note, digest, actor.id],
    );

    await client.query(
      `INSERT INTO document_files
          (document_id, version_id, filename, mime_type, byte_size, sha256, bytes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [documentId, Number(inserted.rows[0].id), filename, mimeType, bytes.length, digest, bytes, actor.id],
    );

    await auditWith(client, actor, "FILE_UPLOADED", "document", documentId,
      `version ${next}: ${filename} (${mimeType}, ${bytes.length} bytes, sha256 ${digest.slice(0, 12)}...)`);
    return next;
  });
}

/**
 * Upload onto a case: a document with that title gets a new version, and a
 * title that does not exist yet becomes a new document with its first version.
 */
export async function uploadToCase(
  caseId: number,
  title: string,
  filename: string,
  mimeType: string,
  bytes: Buffer,
  note: string | null,
  actor: Actor,
): Promise<{ documentId: number; version: number }> {
  const clean = title.trim().length > 0 ? title.trim().slice(0, 200) : filename.replace(/\.[^.]+$/, "").slice(0, 200);

  const existing = await one<{ id: number }>(
    "SELECT id FROM documents WHERE case_id = $1 AND title = $2",
    [caseId, clean],
  );

  if (existing) {
    const version = await addFileVersion(existing.id, filename, mimeType, bytes, note, actor);
    return { documentId: existing.id, version };
  }

  const documentId = await tx(async (client) => {
    const inserted = await client.query<{ id: number }>(
      "INSERT INTO documents (case_id, title, created_by) VALUES ($1, $2, $3) RETURNING id",
      [caseId, clean, actor.id],
    );
    const id = Number(inserted.rows[0].id);
    await auditWith(client, actor, "DOCUMENT_CREATED", "document", id, clean);
    return id;
  });

  const version = await addFileVersion(documentId, filename, mimeType, bytes, note, actor);
  return { documentId, version };
}

/**
 * A document built from a photographed paper: the text the model read becomes
 * the version's body, and the photograph is attached to that same version. The
 * person has already seen and corrected the text before this runs.
 */
export async function createDocumentWithPhoto(
  caseId: number,
  title: string,
  body: string,
  note: string | null,
  filename: string,
  mimeType: string,
  bytes: Buffer,
  actor: Actor,
): Promise<{ documentId: number; version: number }> {
  const clean = (title.trim() || filename.replace(/\.[^.]+$/, "")).slice(0, 200);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const text = body.trim().length > 0 ? body.trim() : `ملف مرفوع: ${filename}`;

  return tx(async (client) => {
    const existing = (
      await client.query<{ id: number }>(
        "SELECT id FROM documents WHERE case_id = $1 AND title = $2 AND deleted_at IS NULL",
        [
        caseId,
        clean,
      ])
    ).rows[0];

    let documentId: number;
    if (existing) {
      documentId = existing.id;
    } else {
      const inserted = await client.query<{ id: number }>(
        "INSERT INTO documents (case_id, title, created_by) VALUES ($1, $2, $3) RETURNING id",
        [caseId, clean, actor.id],
      );
      documentId = Number(inserted.rows[0].id);
      await auditWith(client, actor, "DOCUMENT_CREATED", "document", documentId, clean);
    }

    const last = (
      await client.query<{ version_no: number }>(
        `SELECT version_no FROM document_versions
          WHERE document_id = $1 ORDER BY version_no DESC LIMIT 1 FOR UPDATE`,
        [documentId],
      )
    ).rows[0];
    const next = (last?.version_no ?? 0) + 1;

    const version = await client.query<{ id: number }>(
      `INSERT INTO document_versions (document_id, version_no, body, note, sha256, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [documentId, next, text, note, digest, actor.id],
    );

    await client.query(
      `INSERT INTO document_files
          (document_id, version_id, filename, mime_type, byte_size, sha256, bytes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [documentId, Number(version.rows[0].id), filename, mimeType, bytes.length, digest, bytes, actor.id],
    );

    await auditWith(client, actor, "FILE_UPLOADED", "document", documentId,
      `version ${next}: ${filename} (${mimeType}, ${bytes.length} bytes, read from a photo)`);
    return { documentId, version: next };
  });
}
