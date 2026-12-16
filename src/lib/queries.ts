import "server-only";

import { createHash } from "node:crypto";
import type { PoolClient } from "pg";

import type { Actor } from "./auth";
import { exec, insert, one, PG_ERROR, pgErrorCode, q, scalar, tx } from "./db";
import { makePassword } from "./password";

// Every statement the app cares about, in one file, ported from the ASP.NET
// Core build's Data/Queries.cs. The conflict check, the deadline arithmetic
// and the append-only version numbering are still SQL inside explicit
// transactions, so the database does the work.

export type CaseOverview = {
  id: number;
  case_no: string;
  title: string;
  court: string;
  case_type: string;
  status: string;
  opened_on: string;
  client_id: number;
  client_name: string;
  client_kind: string;
  next_hearing: string | null;
  next_deadline: string | null;
  lawyers: string | null;
};

export type LawyerOnCase = { id: number; full_name: string; role: string; role_on_case: string };
export type LawyerPick = { id: number; full_name: string };

export type HearingClash = {
  id: number | null;
  case_id: number | null;
  starts_at: string | null;
  duration_min: number | null;
  court: string | null;
  room: string | null;
  case_no: string | null;
  title: string | null;
  lawyer: string | null;
  kind: "lawyer" | "case" | "race";
};

export type HearingRow = {
  id: number;
  starts_at: string;
  duration_min: number;
  court: string;
  room: string | null;
  purpose: string | null;
  lawyer: string;
  booked_by: string;
};

export type AgendaRow = {
  id: number;
  starts_at: string;
  duration_min: number;
  court: string;
  room: string | null;
  purpose: string | null;
  case_id: number;
  case_no: string;
  title: string;
  client_name: string;
  lawyer: string;
};

export type DeadlineRow = {
  id: number;
  basis_date: string;
  due_date: string;
  computed_days: number;
  status: string;
  code: string;
  description: string;
  days: number;
  unit: string;
  event_title: string;
  days_left: number;
};

export type DeadlineListRow = {
  id: number;
  basis_date: string;
  due_date: string;
  computed_days: number;
  status: string;
  case_id: number;
  case_no: string;
  title: string;
  client_name: string;
  code: string;
  description: string;
  days: number;
  unit: string;
  days_left: number;
};

export type EventRow = {
  id: number;
  event_type: string;
  event_date: string;
  title: string;
  notes: string | null;
  created_by: string;
  deadline_count: number;
};

export type DocumentRow = {
  id: number;
  title: string;
  created_at: string;
  created_by: string;
  version_count: number;
  last_change: string | null;
  /** The newest uploaded file on this document, if any version carried one. */
  file_id: number | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: number | null;
};

export type DocumentHead = {
  id: number;
  title: string;
  case_id: number;
  case_no: string;
  case_title: string;
  deleted_at: string | null;
};

export type VersionRow = {
  id: number;
  version_no: number;
  note: string | null;
  sha256: string;
  created_at: string;
  created_by: string;
  chars: number;
};

export type VersionFull = {
  id: number;
  document_id: number;
  version_no: number;
  body: string;
  note: string | null;
  sha256: string;
  created_at: string;
  created_by_name: string;
};

export type AuditRow = {
  id: number;
  at: string;
  username: string;
  action: string;
  entity: string | null;
  entity_id: number | null;
  detail: string | null;
  ip: string | null;
};

export type RuleRow = {
  id: number;
  code: string;
  description: string;
  trigger_type: string;
  days: number;
  unit: string;
  updated_at: string;
};

export type ClientRow = { id: number; name: string; kind: string };

export type UserListRow = {
  id: number;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
};

export type AuditActor = { id: number; username: string } | null;

// ---------------------------------------------------------------------------
// Cases and access
// ---------------------------------------------------------------------------
export async function casesFor(actor: Actor, search = ""): Promise<CaseOverview[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (actor.role === "lawyer") {
    params.push(actor.id);
    where.push(
      `EXISTS (SELECT 1 FROM case_lawyers cl WHERE cl.case_id = case_overview.id AND cl.user_id = $${params.length})`,
    );
  }
  if (search.trim().length > 0) {
    params.push(`%${search.trim()}%`);
    const n = `$${params.length}`;
    where.push(`(case_no ILIKE ${n} OR title ILIKE ${n} OR client_name ILIKE ${n} OR court ILIKE ${n})`);
  }

  let sql = "SELECT * FROM case_overview";
  if (where.length > 0) sql += ` WHERE ${where.join(" AND ")}`;
  sql +=
    " ORDER BY CASE WHEN status IN ('won','lost','closed') THEN 1 ELSE 0 END," +
    " next_hearing IS NULL, next_hearing, case_no";

  return q<CaseOverview>(sql, params);
}

export async function getCase(caseId: number): Promise<CaseOverview | null> {
  return one<CaseOverview>("SELECT * FROM case_overview WHERE id = $1", [caseId]);
}

export async function isOnCase(userId: number, caseId: number): Promise<boolean> {
  const row = await one<{ present: number }>(
    "SELECT 1 AS present FROM case_lawyers WHERE case_id = $1 AND user_id = $2",
    [caseId, userId],
  );
  return row !== null;
}

export async function caseLawyers(caseId: number): Promise<LawyerOnCase[]> {
  return q<LawyerOnCase>(
    `SELECT u.id, u.full_name, u.role, cl.role_on_case
       FROM case_lawyers cl JOIN users u ON u.id = cl.user_id
      WHERE cl.case_id = $1
      ORDER BY cl.role_on_case, u.full_name`,
    [caseId],
  );
}

export async function lawyers(): Promise<LawyerPick[]> {
  return q<LawyerPick>(
    `SELECT id, full_name FROM users
      WHERE role IN ('owner','lawyer') AND is_active = true
      ORDER BY full_name`,
  );
}

export async function clients(): Promise<ClientRow[]> {
  return q<ClientRow>("SELECT id, name, kind FROM clients ORDER BY name");
}

// ---------------------------------------------------------------------------
// Hearings: the conflict check runs inside the same transaction as the insert
// ---------------------------------------------------------------------------

/**
 * Hearings that clash with a proposed booking. Both reads lock the rows they
 * return (FOR UPDATE), so a second request for the same slot waits here
 * instead of reading a stale picture. Callers must already be in a transaction.
 */
async function findConflicts(
  client: PoolClient,
  caseId: number,
  lawyerId: number,
  startsAt: string,
  durationMin: number,
): Promise<HearingClash[]> {
  const lawyerClashes: HearingClash[] = (
    await client.query<HearingClash>(
      `SELECT h.id, h.case_id, h.starts_at, h.duration_min, h.court, h.room,
              c.case_no, c.title, u.full_name AS lawyer
         FROM hearings h
         JOIN cases c ON c.id = h.case_id
         JOIN users u ON u.id = h.lead_lawyer_id
        WHERE h.lead_lawyer_id = $1
          AND h.starts_at < ($2::timestamp + ($3::int * interval '1 minute'))
          AND (h.starts_at + (h.duration_min * interval '1 minute')) > $2::timestamp
        FOR UPDATE OF h`,
      [lawyerId, startsAt, durationMin],
    )
  ).rows.map((row) => ({ ...row, kind: "lawyer" as const }));

  const caseClashes = (
    await client.query<HearingClash>(
      `SELECT h.id, h.case_id, h.starts_at, h.duration_min, h.court, h.room,
              c.case_no, c.title, NULL::text AS lawyer
         FROM hearings h
         JOIN cases c ON c.id = h.case_id
        WHERE h.case_id = $1
          AND h.starts_at < ($2::timestamp + ($3::int * interval '1 minute'))
          AND (h.starts_at + (h.duration_min * interval '1 minute')) > $2::timestamp
        FOR UPDATE OF h`,
      [caseId, startsAt, durationMin],
    )
  ).rows.map((row) => ({ ...row, kind: "case" as const }));

  const seen = new Set(lawyerClashes.map((clash) => clash.id));
  for (const clash of caseClashes) {
    if (seen.has(clash.id)) continue;
    lawyerClashes.push(clash);
  }
  return lawyerClashes;
}

export type BookingResult = { id: number | null; conflicts: HearingClash[] };

/** Insert a hearing, or refuse it. Returns the new id or the clashes. */
export async function bookHearing(
  caseId: number,
  startsAt: string,
  durationMin: number,
  court: string,
  room: string | null,
  lawyerId: number,
  purpose: string | null,
  actor: Actor,
): Promise<BookingResult> {
  try {
    return await tx<BookingResult>(async (client) => {
      const clashes = await findConflicts(client, caseId, lawyerId, startsAt, durationMin);
      if (clashes.length > 0) return { id: null, conflicts: clashes };

      const inserted = await client.query<{ id: number }>(
        `INSERT INTO hearings
            (case_id, starts_at, duration_min, court, room, lead_lawyer_id, purpose, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [caseId, startsAt, durationMin, court, room, lawyerId, purpose, actor.id],
      );
      const hearingId = Number(inserted.rows[0].id);

      await auditWith(client, actor, "HEARING_BOOKED", "hearing", hearingId,
        `case ${caseId} at ${startsAt.slice(0, 16)}, ${court}`);
      return { id: hearingId, conflicts: [] };
    });
  } catch (error) {
    const code = pgErrorCode(error);
    // A deadlock, a lock timeout, or the unique slot backstop firing means
    // another booking took that slot at the same moment.
    if (
      code === PG_ERROR.deadlock ||
      code === PG_ERROR.serializationFailure ||
      code === PG_ERROR.lockNotAvailable ||
      code === PG_ERROR.uniqueViolation
    ) {
      return { id: null, conflicts: [{ kind: "race" } as HearingClash] };
    }
    throw error;
  }
}

export async function hearingsForCase(caseId: number): Promise<HearingRow[]> {
  return q<HearingRow>(
    `SELECT h.id, h.starts_at, h.duration_min, h.court, h.room, h.purpose,
            u.full_name AS lawyer, cu.full_name AS booked_by
       FROM hearings h
       JOIN users u ON u.id = h.lead_lawyer_id
       JOIN users cu ON cu.id = h.created_by
      WHERE h.case_id = $1
      ORDER BY h.starts_at DESC`,
    [caseId],
  );
}

export async function agenda(actor: Actor, days = 21): Promise<AgendaRow[]> {
  let sql = `SELECT h.id, h.starts_at, h.duration_min, h.court, h.room, h.purpose,
                    c.id AS case_id, c.case_no, c.title, cl.name AS client_name,
                    u.full_name AS lawyer
               FROM hearings h
               JOIN cases c ON c.id = h.case_id
               JOIN clients cl ON cl.id = c.client_id
               JOIN users u ON u.id = h.lead_lawyer_id
              WHERE h.starts_at >= office_now()::date
                AND h.starts_at < (office_now()::date + $1::int)`;
  const params: unknown[] = [days];
  if (actor.role === "lawyer") {
    params.push(actor.id);
    sql += ` AND h.lead_lawyer_id = $${params.length}`;
  }
  sql += " ORDER BY h.starts_at";
  return q<AgendaRow>(sql, params);
}

// ---------------------------------------------------------------------------
// Deadlines: computed by the database from deadline_rules
// ---------------------------------------------------------------------------

/** One INSERT ... SELECT per event: Postgres computes every due date. */
export async function createDeadlines(
  client: PoolClient,
  eventId: number,
  caseId: number,
  basisDate: string,
  triggerType: string,
): Promise<DeadlineRow[]> {
  await client.query(
    `INSERT INTO deadlines
        (case_id, rule_id, source_event_id, basis_date, due_date, computed_days, status)
     SELECT $1::int, r.id, $2::int, $3::date,
            CASE r.unit WHEN 'weeks' THEN ($3::date + (r.days * 7))
                        ELSE ($3::date + r.days) END,
            CASE r.unit WHEN 'weeks' THEN r.days * 7 ELSE r.days END,
            'open'
       FROM deadline_rules r
      WHERE r.trigger_type = $4::clock_event`,
    [caseId, eventId, basisDate, triggerType],
  );

  const created = await client.query<DeadlineRow>(
    `SELECT d.id, d.basis_date, d.due_date, d.computed_days, d.status,
            r.code, r.description, r.days, r.unit,
            ''::text AS event_title, 0 AS days_left
       FROM deadlines d JOIN deadline_rules r ON r.id = d.rule_id
      WHERE d.source_event_id = $1
      ORDER BY d.due_date`,
    [eventId],
  );
  return created.rows;
}

export async function deadlinesForCase(caseId: number): Promise<DeadlineRow[]> {
  return q<DeadlineRow>(
    `SELECT d.id, d.basis_date, d.due_date, d.computed_days, d.status,
            r.code, r.description, r.days, r.unit,
            e.title AS event_title,
            (d.due_date - office_now()::date) AS days_left
       FROM deadlines d
       JOIN deadline_rules r ON r.id = d.rule_id
       JOIN case_events e ON e.id = d.source_event_id
      WHERE d.case_id = $1
      ORDER BY d.due_date`,
    [caseId],
  );
}

export async function upcomingDeadlines(actor: Actor, onlyOpen = true): Promise<DeadlineListRow[]> {
  let sql = `SELECT d.id, d.basis_date, d.due_date, d.computed_days, d.status,
                    c.id AS case_id, c.case_no, c.title, cl.name AS client_name,
                    r.code, r.description, r.days, r.unit,
                    (d.due_date - office_now()::date) AS days_left
               FROM deadlines d
               JOIN cases c ON c.id = d.case_id
               JOIN clients cl ON cl.id = c.client_id
               JOIN deadline_rules r ON r.id = d.rule_id
              WHERE true`;
  const params: unknown[] = [];
  if (onlyOpen) sql += " AND d.status = 'open'";
  if (actor.role === "lawyer") {
    params.push(actor.id);
    sql += ` AND EXISTS (SELECT 1 FROM case_lawyers clw WHERE clw.case_id = d.case_id AND clw.user_id = $${params.length})`;
  }
  sql += " ORDER BY d.due_date";
  return q<DeadlineListRow>(sql, params);
}

export async function setDeadlineStatus(deadlineId: number, status: string): Promise<void> {
  await exec("UPDATE deadlines SET status = $1::deadline_status WHERE id = $2", [status, deadlineId]);
}

export type DeadlineStatusRow = { id: number; case_id: number; status: string };

export async function deadlineStatusRow(deadlineId: number): Promise<DeadlineStatusRow | null> {
  return one<DeadlineStatusRow>("SELECT id, case_id, status FROM deadlines WHERE id = $1", [deadlineId]);
}

export type DeadlineBefore = { due_date: string; computed_days: number; days: number; unit: string };

/** Re-derive a due date from the current rule. Returns before and after. */
export async function recomputeDeadline(
  deadlineId: number,
): Promise<{ before: DeadlineBefore | null; after: string | null; computedDays: number }> {
  return tx(async (client) => {
    const before = (
      await client.query<DeadlineBefore>(
        `SELECT d.due_date, d.computed_days, r.days, r.unit
           FROM deadlines d JOIN deadline_rules r ON r.id = d.rule_id
          WHERE d.id = $1 FOR UPDATE`,
        [deadlineId],
      )
    ).rows[0];
    if (!before) return { before: null, after: null, computedDays: 0 };

    await client.query(
      `UPDATE deadlines d
          SET due_date = CASE r.unit
                           WHEN 'weeks' THEN d.basis_date + (r.days * 7)
                           ELSE d.basis_date + r.days END,
              computed_days = CASE r.unit WHEN 'weeks' THEN r.days * 7 ELSE r.days END
         FROM deadline_rules r
        WHERE r.id = d.rule_id AND d.id = $1`,
      [deadlineId],
    );

    const after = (
      await client.query<{ due_date: string; computed_days: number }>(
        "SELECT due_date, computed_days FROM deadlines WHERE id = $1",
        [deadlineId],
      )
    ).rows[0];

    return {
      before,
      after: after?.due_date ?? null,
      computedDays: after?.computed_days ?? 0,
    };
  });
}

export async function rules(): Promise<RuleRow[]> {
  return q<RuleRow>("SELECT * FROM deadline_rules ORDER BY trigger_type, code");
}

export async function updateRule(
  ruleId: number,
  days: number,
  unit: string,
  actor: Actor,
  ip: string | null,
): Promise<RuleRow | null> {
  const before = await one<RuleRow>("SELECT * FROM deadline_rules WHERE id = $1", [ruleId]);
  if (!before) return null;
  await exec("UPDATE deadline_rules SET days = $1, unit = $2::rule_unit, updated_at = office_now() WHERE id = $3", [
    days,
    unit,
    ruleId,
  ]);
  await audit(actor, "RULE_UPDATED", "deadline_rule", ruleId,
    `${before.code}: ${before.days} ${before.unit} -> ${days} ${unit}`, ip);
  return before;
}

// ---------------------------------------------------------------------------
// Document versions: append-only, numbered inside a transaction
// ---------------------------------------------------------------------------
// The archive migration adds documents.deleted_at. Until it has been run on a
// database, reading must still work: a missing column is a reason to skip the
// filter, not a reason to take the case page down. Writing stays strict, so the
// scan page can say plainly that the database needs the update.
let archiveReady: boolean | null = null;
let archiveCheckedAt = 0;
const ARCHIVE_CHECK_MS = 60_000;

async function archiveReadyNow(): Promise<boolean> {
  // Re-asked once a minute, so a migration run after a deploy is picked up by
  // the next request instead of waiting for this server process to die.
  if (archiveReady !== null && Date.now() - archiveCheckedAt < ARCHIVE_CHECK_MS) return archiveReady;
  try {
    const row = await one<{ ok: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
          WHERE table_name = 'documents' AND column_name = 'deleted_at'
       ) AS ok`,
    );
    archiveReady = Boolean(row?.ok);
  } catch {
    archiveReady = false;
  }
  archiveCheckedAt = Date.now();
  return archiveReady;
}

export async function documentsForCase(caseId: number): Promise<DocumentRow[]> {
  const archived = await archiveReadyNow();
  return q<DocumentRow>(
    `SELECT d.id, d.title, d.created_at, u.full_name AS created_by,
            (SELECT COUNT(*) FROM document_versions v WHERE v.document_id = d.id) AS version_count,
            (SELECT MAX(v.created_at) FROM document_versions v WHERE v.document_id = d.id) AS last_change,
            f.id AS file_id, f.filename AS file_name, f.mime_type AS file_mime, f.byte_size AS file_size
       FROM documents d
       JOIN users u ON u.id = d.created_by
       LEFT JOIN LATERAL (
            SELECT df.id, df.filename, df.mime_type, df.byte_size
              FROM document_files df
             WHERE df.document_id = d.id
             ORDER BY df.version_id DESC, df.id DESC
             LIMIT 1
       ) f ON true
      WHERE d.case_id = $1${archived ? " AND d.deleted_at IS NULL" : ""}
      ORDER BY d.title`,
    [caseId],
  );
}

export async function getDocument(documentId: number): Promise<DocumentHead | null> {
  const archived = await archiveReadyNow();
  return one<DocumentHead>(
    `SELECT d.id, d.title, d.case_id, c.case_no, c.title AS case_title,
            ${archived ? "d.deleted_at" : "NULL::timestamp AS deleted_at"}
       FROM documents d JOIN cases c ON c.id = d.case_id
      WHERE d.id = $1`,
    [documentId],
  );
}

export async function versionsFor(documentId: number): Promise<VersionRow[]> {
  return q<VersionRow>(
    `SELECT v.id, v.version_no, v.note, v.sha256, v.created_at,
            u.full_name AS created_by, char_length(v.body) AS chars
       FROM document_versions v JOIN users u ON u.id = v.created_by
      WHERE v.document_id = $1
      ORDER BY v.version_no DESC`,
    [documentId],
  );
}

export async function getVersion(
  documentId: number,
  versionNo: number | null = null,
): Promise<VersionFull | null> {
  const columns = `SELECT v.id, v.document_id, v.version_no, v.body, v.note, v.sha256, v.created_at,
                          u.full_name AS created_by_name
                     FROM document_versions v JOIN users u ON u.id = v.created_by
                    WHERE v.document_id = $1`;
  if (versionNo !== null) {
    return one<VersionFull>(`${columns} AND v.version_no = $2`, [documentId, versionNo]);
  }
  return one<VersionFull>(`${columns} ORDER BY v.version_no DESC LIMIT 1`, [documentId]);
}

/** Insert version n+1. The previous rows are never touched. */
export async function addVersion(
  documentId: number,
  body: string,
  note: string | null,
  actor: Actor,
): Promise<number> {
  return tx(async (client) => {
    const last = (
      await client.query<{ version_no: number }>(
        `SELECT version_no FROM document_versions
          WHERE document_id = $1 ORDER BY version_no DESC LIMIT 1 FOR UPDATE`,
        [documentId],
      )
    ).rows[0];

    const next = (last?.version_no ?? 0) + 1;
    const digest = createHash("sha256").update(body, "utf8").digest("hex");

    await client.query(
      `INSERT INTO document_versions (document_id, version_no, body, note, sha256, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [documentId, next, body, note, digest, actor.id],
    );

    await auditWith(client, actor, "VERSION_ADDED", "document", documentId,
      `version ${next} (${body.length} chars, sha256 ${digest.slice(0, 12)}...)`);
    return next;
  });
}

// ---------------------------------------------------------------------------
// Cases, clients, users
// ---------------------------------------------------------------------------
export async function eventsForCase(caseId: number): Promise<EventRow[]> {
  return q<EventRow>(
    `SELECT e.id, e.event_type, e.event_date, e.title, e.notes, u.full_name AS created_by,
            (SELECT COUNT(*) FROM deadlines d WHERE d.source_event_id = e.id) AS deadline_count
       FROM case_events e JOIN users u ON u.id = e.created_by
      WHERE e.case_id = $1
      ORDER BY e.event_date DESC, e.id DESC`,
    [caseId],
  );
}

/** Store the event and let the database compute every deadline it triggers. */
export async function recordEvent(
  caseId: number,
  eventType: string,
  eventDate: string,
  title: string,
  notes: string | null,
  actor: Actor,
): Promise<DeadlineRow[]> {
  return tx(async (client) => {
    const inserted = await client.query<{ id: number }>(
      `INSERT INTO case_events (case_id, event_type, event_date, title, notes, created_by)
       VALUES ($1, $2::clock_event, $3::date, $4, $5, $6)
       RETURNING id`,
      [caseId, eventType, eventDate, title, notes, actor.id],
    );
    const eventId = Number(inserted.rows[0].id);

    const created = await createDeadlines(client, eventId, caseId, eventDate, eventType);

    await auditWith(client, actor, "EVENT_RECORDED", "case", caseId,
      `${eventType} on ${eventDate}: ${title}`);
    if (created.length > 0) {
      await auditWith(client, actor, "DEADLINES_CREATED", "case", caseId,
        created
          .map((row) => `${row.code} ${row.basis_date}+${row.computed_days}d = ${row.due_date}`)
          .join(", "));
    }
    return created;
  });
}

export async function createDocument(
  caseId: number,
  title: string,
  body: string,
  note: string | null,
  actor: Actor,
): Promise<number> {
  const documentId = await tx(async (client) => {
    const inserted = await client.query<{ id: number }>(
      "INSERT INTO documents (case_id, title, created_by) VALUES ($1, $2, $3) RETURNING id",
      [caseId, title, actor.id],
    );
    const id = Number(inserted.rows[0].id);
    await auditWith(client, actor, "DOCUMENT_CREATED", "document", id, title);
    return id;
  });

  await addVersion(documentId, body, note && note.length > 0 ? note : "First version", actor);
  return documentId;
}

export async function createCase(
  caseNo: string,
  title: string,
  clientId: number,
  court: string,
  caseType: string,
  openedOn: string,
  lawyerIds: number[],
  actor: Actor,
): Promise<number> {
  return tx(async (client) => {
    const inserted = await client.query<{ id: number }>(
      `INSERT INTO cases (case_no, title, client_id, court, case_type, status, opened_on, created_by)
       VALUES ($1, $2, $3, $4, $5::case_type, 'open', $6::date, $7)
       RETURNING id`,
      [caseNo, title, clientId, court, caseType, openedOn, actor.id],
    );
    const caseId = Number(inserted.rows[0].id);

    for (const lawyerId of lawyerIds) {
      await client.query(
        "INSERT INTO case_lawyers (case_id, user_id, role_on_case) VALUES ($1, $2, 'lead') ON CONFLICT DO NOTHING",
        [caseId, lawyerId],
      );
    }

    await auditWith(client, actor, "CASE_CREATED", "case", caseId, `${caseNo} - ${title}`);
    return caseId;
  });
}

export async function createClient(
  name: string,
  kind: string,
  phone: string | null,
  address: string | null,
  actor: Actor,
  ip: string | null,
): Promise<number> {
  const clientId = await insert(
    `INSERT INTO clients (name, kind, phone, address)
     VALUES ($1, $2::client_kind, $3, $4) RETURNING id`,
    [name, kind, phone, address],
  );
  await audit(actor, "CLIENT_CREATED", "client", clientId, name, ip);
  return clientId;
}

export async function usersList(): Promise<UserListRow[]> {
  return q<UserListRow>(
    `SELECT id, username, full_name, role, is_active, created_at
       FROM users ORDER BY role, full_name`,
  );
}

export async function createUser(
  username: string,
  fullName: string,
  role: string,
  password: string,
  actor: Actor,
  ip: string | null,
): Promise<number> {
  const userId = await insert(
    `INSERT INTO users (username, full_name, role, password_hash)
     VALUES ($1, $2, $3::user_role, $4) RETURNING id`,
    [username, fullName, role, makePassword(password)],
  );
  await audit(actor, "USER_CREATED", "user", userId, `${username} (${role})`, ip);
  return userId;
}

export async function setUserActive(
  userId: number,
  active: boolean,
  actor: Actor,
  ip: string | null,
): Promise<void> {
  await exec("UPDATE users SET is_active = $1 WHERE id = $2", [active, userId]);
  await audit(actor, "USER_STATUS_CHANGED", "user", userId, active ? "active" : "disabled", ip);
}

/** The stored hash, for the one screen that asks for the old password again. */
export async function userPasswordHash(userId: number): Promise<string | null> {
  const row = await one<{ password_hash: string }>(
    "SELECT password_hash FROM users WHERE id = $1",
    [userId],
  );
  return row ? row.password_hash : null;
}

/** A new password for one user. The caller has already checked authority. */
export async function setUserPassword(
  userId: number,
  password: string,
  actor: Actor,
  ip: string | null,
): Promise<void> {
  await exec("UPDATE users SET password_hash = $1 WHERE id = $2", [makePassword(password), userId]);
  await audit(actor, "PASSWORD_CHANGED", "user", userId, "own password changed", ip);
}

/** Take a document out of the office's sight without touching its history. */
export async function archiveDocument(documentId: number, actor: Actor, ip: string | null): Promise<boolean> {
  const changed = await exec(
    "UPDATE documents SET deleted_at = office_now(), deleted_by = $2 WHERE id = $1 AND deleted_at IS NULL",
    [documentId, actor.id],
  );
  if (changed > 0) await audit(actor, "DOCUMENT_ARCHIVED", "document", documentId, "archived", ip);
  return changed > 0;
}

/** Put an archived document back, owner only at the call site. */
export async function restoreDocument(documentId: number, actor: Actor, ip: string | null): Promise<boolean> {
  const changed = await exec(
    "UPDATE documents SET deleted_at = NULL, deleted_by = NULL WHERE id = $1 AND deleted_at IS NOT NULL",
    [documentId],
  );
  if (changed > 0) await audit(actor, "DOCUMENT_RESTORED", "document", documentId, "restored", ip);
  return changed > 0;
}

export type ArchivedDocument = {
  id: number;
  title: string;
  case_id: number;
  case_no: string;
  deleted_at: string;
  deleted_by: string | null;
  version_count: number;
};

/** The owner's «المحذوف» list: everything archived, newest first. */
export async function archivedDocuments(): Promise<ArchivedDocument[]> {
  if (!(await archiveReadyNow())) return [];
  return q<ArchivedDocument>(
    `SELECT d.id, d.title, d.case_id, c.case_no, d.deleted_at, u.full_name AS deleted_by,
            (SELECT COUNT(*) FROM document_versions v WHERE v.document_id = d.id) AS version_count
       FROM documents d
       JOIN cases c ON c.id = d.case_id
       LEFT JOIN users u ON u.id = d.deleted_by
      WHERE d.deleted_at IS NOT NULL
      ORDER BY d.deleted_at DESC`,
  );
}

export async function setCaseStatus(caseId: number, status: string): Promise<void> {
  await exec("UPDATE cases SET status = $1::case_status WHERE id = $2", [status, caseId]);
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------
function truncate(text: string | null, length: number): string | null {
  if (text === null) return null;
  return text.length <= length ? text : text.slice(0, length);
}

export async function audit(
  actor: AuditActor,
  action: string,
  entity: string | null = null,
  entityId: number | null = null,
  detail: string | null = null,
  ip: string | null = null,
): Promise<void> {
  await exec(
    `INSERT INTO audit_log (user_id, username, action, entity, entity_id, detail, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [actor?.id ?? null, actor?.username ?? "anonymous", action, entity, entityId, truncate(detail, 500), ip],
  );
}

export async function auditWith(
  client: PoolClient,
  actor: AuditActor,
  action: string,
  entity: string | null,
  entityId: number | null,
  detail: string | null,
): Promise<void> {
  await client.query(
    `INSERT INTO audit_log (user_id, username, action, entity, entity_id, detail, ip)
     VALUES ($1, $2, $3, $4, $5, $6, NULL)`,
    [actor?.id ?? null, actor?.username ?? "anonymous", action, entity, entityId, truncate(detail, 500)],
  );
}

export async function auditRows(
  limit = 200,
  entity: string | null = null,
  entityId: number | null = null,
  action: string | null = null,
): Promise<AuditRow[]> {
  let sql = `SELECT a.id, a.at, a.username, a.action, a.entity, a.entity_id, a.detail, a.ip
               FROM audit_log a WHERE true`;
  const params: unknown[] = [];
  if (entity) {
    params.push(entity);
    sql += ` AND a.entity = $${params.length}`;
  }
  if (entityId !== null) {
    params.push(entityId);
    sql += ` AND a.entity_id = $${params.length}`;
  }
  if (action) {
    params.push(action);
    sql += ` AND a.action = $${params.length}`;
  }
  params.push(limit);
  sql += ` ORDER BY a.id DESC LIMIT $${params.length}`;
  return q<AuditRow>(sql, params);
}

export async function auditActions(): Promise<string[]> {
  const rows = await q<{ action: string }>("SELECT DISTINCT action FROM audit_log ORDER BY action");
  return rows.map((row) => row.action);
}

export async function countUsers(): Promise<number> {
  return Number((await scalar<string>("SELECT COUNT(*) FROM users")) ?? 0);
}

// ---------------------------------------------------------------------------
// Sign-in lookup
// ---------------------------------------------------------------------------
export type LoginUser = {
  id: number;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  password_hash: string;
};

export async function findUserByUsername(username: string): Promise<LoginUser | null> {
  return one<LoginUser>("SELECT * FROM users WHERE username = $1", [username]);
}

export async function userActiveRow(userId: number): Promise<{ id: number; is_active: boolean } | null> {
  return one<{ id: number; is_active: boolean }>("SELECT id, is_active FROM users WHERE id = $1", [userId]);
}

export async function caseStatusRow(caseId: number): Promise<{ id: number; status: string } | null> {
  return one<{ id: number; status: string }>("SELECT id, status FROM cases WHERE id = $1", [caseId]);
}

export async function ruleExists(ruleId: number): Promise<boolean> {
  return (await one<{ id: number }>("SELECT id FROM deadline_rules WHERE id = $1", [ruleId])) !== null;
}
