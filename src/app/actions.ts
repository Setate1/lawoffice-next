"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  canBookHearing,
  canEditCase,
  checkPassword,
  clientIp,
  getActor,
  signInCookie,
  type Actor,
} from "@/lib/auth";
import { randomUUID } from "node:crypto";

import { decodeFlashBox, encodeFlashBox, FLASH_COOKIE, type FlashKind } from "@/lib/flash";
import { formatDate, label, ruleLabel, t, tArgs, type Lang } from "@/lib/i18n";
import * as db from "@/lib/queries";
import { pickModel, probeGenerate, probeModels, rememberedModel } from "@/lib/scan";
import { getLang } from "@/lib/request";
import {
  formErrors,
  integerRange,
  maxLength,
  optional,
  requiredField,
  requiredMoment,
  text,
  trimmed,
  type FieldProblem,
} from "@/lib/validate";

// One-shot banner: written here, shown once by the page that reads it.
async function note(kind: FlashKind, message: string): Promise<void> {
  const jar = await cookies();
  const existing = decodeFlashBox(jar.get(FLASH_COOKIE)?.value);
  // A fresh id every time: the page that showed the previous banner clears
  // exactly that banner, and can never wipe the message written after it.
  const box = { id: randomUUID(), items: [...(existing?.items ?? []), { kind, text: message }] };
  jar.set(FLASH_COOKIE, encodeFlashBox(box), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
  });
}

/** Only an address on this site is accepted as a return address. */
function safeNext(next: string | null | undefined): string {
  if (!next) return "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

/** Where the button was pressed, or a safe fallback. */
async function backTo(fallback: string): Promise<never> {
  const h = await headers();
  const referer = h.get("referer");
  if (referer) {
    try {
      const url = new URL(referer);
      const host = h.get("host");
      if (host && url.host === host) redirect(`${url.pathname}${url.search}`);
    } catch {
      // A malformed referer falls through to the fallback.
    }
  }
  redirect(fallback);
}

/** A refused request still gets its audit row, then the 403 card. */
async function deny(rule: string): Promise<never> {
  redirect(`/forbidden?rule=${encodeURIComponent(rule)}`);
}

async function mustBeOwner(actor: Actor, lang: Lang): Promise<void> {
  if (actor.role !== "owner") {
    await db.audit(
      actor,
      "ACCESS_DENIED",
      "page",
      null,
      `role ${actor.role} asked for an owner-only action (${t(lang, "deny_page").replace("{roles}", "owner")})`,
      await clientIp(),
    );
    await deny("deny_page");
  }
}

// ---------------------------------------------------------------------------
// Sign in and out
// ---------------------------------------------------------------------------
export async function loginAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const next = safeNext(text(formData, "next"));
  const username = trimmed(formData, "Username");
  const password = text(formData, "Password");
  const ip = await clientIp();

  const user = await db.findUserByUsername(username);
  if (user && user.is_active && checkPassword(password, user.password_hash)) {
    await signInCookie(user.id);
    await db.audit(user, "LOGIN", "user", user.id, "signed in", ip);
    redirect(next);
  }

  await db.audit(null, "LOGIN_FAILED", "user", null, `username=${username}`, ip);
  await note("error", t(lang, "login_failed"));
  redirect(`/login/?next=${encodeURIComponent(next)}`);
}

// ---------------------------------------------------------------------------
// Cases: status, events, intake, clients
// ---------------------------------------------------------------------------
const CASE_STATUSES = ["open", "on_hold", "won", "lost", "closed"];

export async function setCaseStatusAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const caseId = Number(formData.get("caseId"));
  if (!(await canEditCase(actor, caseId))) await deny("deny_case_status");

  const status = trimmed(formData, "status");
  const current = await db.caseStatusRow(caseId);
  if (!current) redirect("/");
  if (!CASE_STATUSES.includes(status)) {
    await note("error", t(lang, "case_status_invalid"));
    redirect(`/cases/${caseId}`);
  }
  if (current.status !== status) {
    await db.setCaseStatus(caseId, status);
    await db.audit(
      actor,
      "CASE_STATUS_CHANGED",
      "case",
      caseId,
      `${current.status} -> ${status}`,
      await clientIp(),
    );
    await note("ok", tArgs(lang, "case_status_saved", { status: label(lang, status, "st") }));
  }
  redirect(`/cases/${caseId}`);
}

export async function recordEventAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const caseId = Number(formData.get("caseId"));
  if (!(await canEditCase(actor, caseId))) await deny("deny_events");

  const problems: FieldProblem[] = [];
  const eventType = trimmed(formData, "EventType");
  if (!["judgment", "notification", "filing"].includes(eventType)) {
    problems.push({ field: "event_type", missing: eventType.length === 0 });
  }
  const eventDate = requiredMoment(formData, "EventDate", problems);
  requiredField(formData, "Title", problems);
  maxLength(formData, "Title", 200, problems);
  maxLength(formData, "Notes", 500, problems);

  if (problems.length > 0) {
    await note("error", tArgs(lang, "form_invalid", { errors: formErrors(lang, problems) }));
    redirect(`/cases/${caseId}`);
  }

  const created = await db.recordEvent(
    caseId,
    eventType,
    (eventDate ?? "").slice(0, 10),
    trimmed(formData, "Title"),
    optional(formData, "Notes"),
    actor,
  );

  if (created.length > 0) {
    const summary = created
      .map((row) => `${ruleLabel(lang, row.code)} ${t(lang, "due_on")} ${formatDate(lang, row.due_date, "d M Y")}`)
      .join(", ");
    await note("ok", tArgs(lang, "event_saved", { list: summary }));
  } else {
    await note("warn", t(lang, "no_rule"));
  }
  redirect(`/cases/${caseId}`);
}

const CASE_TYPES = ["civil", "commercial", "criminal", "family", "labour", "administrative"];

export async function createCaseAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);

  const problems: FieldProblem[] = [];
  requiredField(formData, "CaseNo", problems);
  maxLength(formData, "CaseNo", 40, problems);
  requiredField(formData, "Title", problems);
  maxLength(formData, "Title", 200, problems);
  const clientId = Number(trimmed(formData, "ClientId"));
  if (!Number.isInteger(clientId) || clientId <= 0) problems.push({ field: "client_id", missing: true });
  requiredField(formData, "Court", problems);
  maxLength(formData, "Court", 120, problems);
  const caseType = trimmed(formData, "CaseType");
  if (!CASE_TYPES.includes(caseType)) problems.push({ field: "case_type", missing: false });
  const openedOn = requiredMoment(formData, "OpenedOn", problems);
  const lawyerIds = formData
    .getAll("LawyerIds")
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
  if (lawyerIds.length === 0) problems.push({ field: "lawyer_ids", missing: true });

  if (problems.length > 0) {
    await note("error", tArgs(lang, "form_invalid", { errors: formErrors(lang, problems) }));
    redirect("/cases/new");
  }

  const caseId = await db.createCase(
    trimmed(formData, "CaseNo"),
    trimmed(formData, "Title"),
    clientId,
    trimmed(formData, "Court"),
    caseType,
    (openedOn ?? "").slice(0, 10),
    lawyerIds,
    actor,
  );
  await note("ok", tArgs(lang, "case_created", { no: trimmed(formData, "CaseNo") }));
  redirect(`/cases/${caseId}`);
}

export async function createClientAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);

  const problems: FieldProblem[] = [];
  const name = trimmed(formData, "Name");
  if (name.length === 0) problems.push({ field: "name", missing: true });
  maxLength(formData, "Name", 160, problems);
  const kind = trimmed(formData, "Kind");
  if (kind !== "person" && kind !== "company") problems.push({ field: "kind", missing: false });
  maxLength(formData, "Phone", 30, problems);
  maxLength(formData, "Address", 255, problems);

  if (problems.length > 0) {
    await note("error", t(lang, "client_invalid"));
    redirect("/cases/new");
  }

  await db.createClient(name, kind, optional(formData, "Phone"), optional(formData, "Address"), actor, await clientIp());
  await note("ok", tArgs(lang, "client_added", { name }));
  redirect("/cases/new");
}

// ---------------------------------------------------------------------------
// Hearings
// ---------------------------------------------------------------------------
function conflictText(lang: Lang, clash: db.HearingClash): string {
  if (clash.kind === "race") return t(lang, "conflict_race");
  const when = formatDate(lang, clash.starts_at, "d M Y, H:i");
  if (clash.kind === "lawyer") {
    return tArgs(lang, "conflict_lawyer", {
      lawyer: clash.lawyer ?? "",
      when,
      case_no: clash.case_no ?? "",
      court: clash.court ?? "",
    });
  }
  return tArgs(lang, "conflict_case", {
    when,
    court: clash.court ?? "",
    case_no: clash.case_no ?? "",
  });
}

export async function bookHearingAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const caseId = Number(formData.get("caseId"));

  const found = await db.getCase(caseId);
  if (!found) redirect("/");
  if (!(await canBookHearing(actor, caseId))) await deny("deny_book");

  const problems: FieldProblem[] = [];
  const startsAt = requiredMoment(formData, "StartsAt", problems);
  const durationMin = integerRange(formData, "DurationMin", 15, 480, problems);
  requiredField(formData, "Court", problems);
  maxLength(formData, "Court", 120, problems);
  maxLength(formData, "Room", 40, problems);
  const lawyerId = Number(trimmed(formData, "LawyerId"));
  if (!Number.isInteger(lawyerId) || lawyerId <= 0) problems.push({ field: "lawyer_id", missing: true });
  maxLength(formData, "Purpose", 200, problems);

  if (problems.length > 0 || startsAt === null || durationMin === null) {
    await note("error", tArgs(lang, "form_invalid", { errors: formErrors(lang, problems) }));
    redirect(`/cases/${caseId}`);
  }

  const court = trimmed(formData, "Court");
  const result = await db.bookHearing(
    caseId,
    startsAt,
    durationMin,
    court,
    optional(formData, "Room"),
    lawyerId,
    optional(formData, "Purpose"),
    actor,
  );

  if (result.conflicts.length > 0) {
    const detail = result.conflicts.map((clash) => conflictText(lang, clash)).join(" | ");
    await db.audit(
      actor,
      "HEARING_REFUSED",
      "case",
      caseId,
      `${startsAt.slice(0, 16)} ${court}: ${detail}`,
      await clientIp(),
    );
    await note("error", `${t(lang, "refused")} ${detail}`);
    redirect(`/cases/${caseId}`);
  }

  await note("ok", tArgs(lang, "booked", { when: formatDate(lang, startsAt, "d M Y, H:i"), court }));
  redirect(`/cases/${caseId}?new=${result.id}#hearings`);
}

// ---------------------------------------------------------------------------
// Deadlines
// ---------------------------------------------------------------------------
const DEADLINE_STATUSES = ["open", "done", "missed"];

export async function setDeadlineStatusAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const deadlineId = Number(formData.get("deadlineId"));

  const deadline = await db.deadlineStatusRow(deadlineId);
  if (!deadline) redirect("/deadlines");
  if (!(await canEditCase(actor, deadline.case_id))) await deny("deny_deadline");

  const asked = trimmed(formData, "status");
  const chosen = DEADLINE_STATUSES.includes(asked) ? asked : "done";
  await db.setDeadlineStatus(deadlineId, chosen);
  await db.audit(
    actor,
    "DEADLINE_STATUS",
    "deadline",
    deadlineId,
    `${deadline.status} -> ${chosen}`,
    await clientIp(),
  );
  await note("ok", tArgs(lang, "deadline_status", { status: label(lang, chosen, "st") }));
  await backTo("/deadlines");
}

export async function recomputeDeadlineAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);
  const deadlineId = Number(formData.get("deadlineId"));

  const result = await db.recomputeDeadline(deadlineId);
  if (result.before && result.after) {
    await db.audit(
      actor,
      "DEADLINE_RECOMPUTED",
      "deadline",
      deadlineId,
      `${result.before.due_date} -> ${result.after} (${result.computedDays} days)`,
      await clientIp(),
    );
    await note(
      "ok",
      tArgs(lang, "recomputed", {
        before: formatDate(lang, result.before.due_date, "d M Y"),
        after: formatDate(lang, result.after, "d M Y"),
      }),
    );
  }
  await backTo("/deadlines");
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
export async function createDocumentAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const caseId = Number(formData.get("caseId"));
  if (!(await canEditCase(actor, caseId))) await deny("deny_doc_edit");

  const problems: FieldProblem[] = [];
  requiredField(formData, "Title", problems);
  maxLength(formData, "Title", 200, problems);
  requiredField(formData, "Body", problems);
  maxLength(formData, "Note", 200, problems);

  if (problems.length > 0) {
    await note("error", tArgs(lang, "form_invalid", { errors: formErrors(lang, problems) }));
    redirect(`/cases/${caseId}`);
  }

  const documentId = await db.createDocument(
    caseId,
    trimmed(formData, "Title"),
    text(formData, "Body"),
    optional(formData, "Note"),
    actor,
  );
  await note("ok", t(lang, "doc_created"));
  redirect(`/documents/${documentId}`);
}

export async function addVersionAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const documentId = Number(formData.get("documentId"));

  const doc = await db.getDocument(documentId);
  if (!doc) redirect("/");
  if (!(await canEditCase(actor, doc.case_id))) await deny("deny_doc_edit");

  const problems: FieldProblem[] = [];
  requiredField(formData, "Body", problems);
  maxLength(formData, "Note", 200, problems);
  if (problems.length > 0) {
    await note("error", tArgs(lang, "form_invalid", { errors: formErrors(lang, problems) }));
    redirect(`/documents/${documentId}`);
  }

  const number = await db.addVersion(documentId, text(formData, "Body"), optional(formData, "Note"), actor);
  await note("ok", tArgs(lang, "version_saved", { n: number }));
  redirect(`/documents/${documentId}?v=${number}&new=1`);
}

// ---------------------------------------------------------------------------
// Owner-only: users and deadline rules
// ---------------------------------------------------------------------------
const ROLES = ["owner", "lawyer", "secretary"];

export async function createUserAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);

  const problems: FieldProblem[] = [];
  requiredField(formData, "Username", problems);
  maxLength(formData, "Username", 50, problems);
  requiredField(formData, "FullName", problems);
  maxLength(formData, "FullName", 120, problems);
  const role = trimmed(formData, "Role");
  if (!ROLES.includes(role)) problems.push({ field: "role", missing: false });
  const password = text(formData, "Password");
  if (password.length === 0) problems.push({ field: "password", missing: true });
  else if (password.length < 8) problems.push({ field: "password", missing: false });

  if (problems.length > 0) {
    await note("error", tArgs(lang, "form_invalid", { errors: formErrors(lang, problems) }));
    redirect("/admin/users");
  }

  await db.createUser(trimmed(formData, "Username"), trimmed(formData, "FullName"), role, password, actor, await clientIp());
  await note("ok", tArgs(lang, "user_created", { name: trimmed(formData, "Username") }));
  redirect("/admin/users");
}

export async function toggleUserAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);

  const userId = Number(formData.get("user_id"));
  const target = await db.userActiveRow(userId);
  if (target && target.id !== actor.id) {
    await db.setUserActive(target.id, !target.is_active, actor, await clientIp());
  }
  redirect("/admin/users");
}

// ---------------------------------------------------------------------------
// My own password: the one thing a person must be able to change themselves
// ---------------------------------------------------------------------------
export async function changeOwnPasswordAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const back = "/admin/users";

  const current = text(formData, "CurrentPassword");
  const next = text(formData, "NewPassword");
  const confirm = text(formData, "ConfirmPassword");

  const stored = await db.userPasswordHash(actor.id);
  if (!stored || !checkPassword(current, stored)) {
    await note("error", t(lang, "password_wrong"));
    redirect(back);
  }
  if (next.length < 8) {
    await note("error", t(lang, "password_short"));
    redirect(back);
  }
  if (next !== confirm) {
    await note("error", t(lang, "password_mismatch"));
    redirect(back);
  }
  if (next === current) {
    await note("error", t(lang, "password_same"));
    redirect(back);
  }

  await db.setUserPassword(actor.id, next, actor, await clientIp());
  await note("ok", t(lang, "password_changed"));
  redirect(back);
}

// ---------------------------------------------------------------------------
// Archiving a document (and putting it back)
// ---------------------------------------------------------------------------
export async function archiveDocumentAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");

  const documentId = Number(formData.get("documentId"));
  const doc = await db.getDocument(documentId);
  if (!doc) redirect("/cases");
  if (!(await canEditCase(actor, doc.case_id))) await deny("deny_doc_edit");

  const done = await db.archiveDocument(documentId, actor, await clientIp());
  await note(done ? "ok" : "error", t(lang, done ? "document_deleted" : "document_delete_failed"));
  redirect(`/cases/${doc.case_id}`);
}

export async function restoreDocumentAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);

  const documentId = Number(formData.get("documentId"));
  const done = await db.restoreDocument(documentId, actor, await clientIp());
  await note(done ? "ok" : "error", t(lang, done ? "document_restored" : "document_restore_failed"));
  redirect("/admin/deleted");
}

// ---------------------------------------------------------------------------
// The scan check: one click that says what the key can call and whether a
// model actually answers. Built because "no result" told nobody anything.
// ---------------------------------------------------------------------------
export async function scanCheckAction(): Promise<void> {
  const actor = await getActor();
  if (!actor) redirect("/login/");
  const lang = await getLang();
  await mustBeOwner(actor, lang);

  const probe = await probeModels();
  const first = (await pickModel()) || probe.usable[0] || "";
  const test = first
    ? await probeGenerate(first)
    : { model: "", status: 0, detail: "no generateContent model was listed" };

  const parts = [
    probe.error
      ? `list: ${probe.error}`
      : `list: ${probe.total} models, ${probe.usable.length} can generateContent`,
    probe.usable.length > 0 ? `ids: ${probe.usable.slice(0, 12).join(", ")}` : "",
    first ? `pick: ${first}` : "",
    test.model
      ? `test ${test.model}: ${test.status === 200 ? "HTTP 200 ok" : `HTTP ${test.status} ${test.detail}`}`
      : `test: ${test.detail}`,
  ].filter(Boolean);

  await note("ok", parts.join(" · ").slice(0, 900));
  redirect("/admin/scan");
}

export async function updateRuleAction(formData: FormData): Promise<void> {
  const lang = await getLang();
  const actor = await getActor();
  if (!actor) redirect("/login/");
  await mustBeOwner(actor, lang);

  const ruleId = Number(formData.get("rule_id"));
  const problems: FieldProblem[] = [];
  const days = integerRange(formData, "Days", 1, 365, problems);
  const unit = trimmed(formData, "Unit");
  if (unit !== "days" && unit !== "weeks") problems.push({ field: "unit", missing: false });

  if ((await db.ruleExists(ruleId)) && problems.length === 0 && days !== null) {
    await db.updateRule(ruleId, days, unit, actor, await clientIp());
    await note("ok", t(lang, "rule_updated"));
  }
  redirect("/admin/rules");
}
