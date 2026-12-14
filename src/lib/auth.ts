import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { one } from "./db";
import { isOnCase } from "./queries";

export { checkPassword, makePassword, randomToken } from "./password";

// ---------------------------------------------------------------------------
// The session: one signed cookie, 12 hours, no server-side session table.
// ---------------------------------------------------------------------------
export const SESSION_COOKIE = "law_auth";
const SESSION_HOURS = 12;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET is not set (or is shorter than 16 characters). Sign-in cookies cannot be " +
        "signed without it. Set it in the environment, for example: " +
        'node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"',
    );
  }
  // Development only: a fixed fallback so `npm run dev` works out of the box.
  return "development-only-session-secret-do-not-use-in-production";
}

function sign(value: string): string {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

function encodeSession(userId: number, expiresAt: number): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: expiresAt }), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(raw: string): { uid: number; exp: number } | null {
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = raw.slice(0, dot);
  const signature = raw.slice(dot + 1);
  const expected = sign(payload);
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    const uid = Number(parsed.uid);
    const exp = Number(parsed.exp);
    if (!Number.isInteger(uid) || !Number.isFinite(exp)) return null;
    if (Date.now() >= exp) return null;
    return { uid, exp };
  } catch {
    return null;
  }
}

export type Actor = {
  id: number;
  username: string;
  fullName: string;
  role: "owner" | "lawyer" | "secretary";
  isActive: boolean;
  createdAt: string;
};

type UserRowDb = {
  id: number;
  username: string;
  full_name: string;
  role: Actor["role"];
  is_active: boolean;
  created_at: string;
};

/** The signed-in user, loaded fresh from the database on every request. */
export async function getActor(): Promise<Actor | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const session = decodeSession(raw);
  if (!session) return null;
  const row = await one<UserRowDb>(
    "SELECT id, username, full_name, role, is_active, created_at FROM users WHERE id = $1 AND is_active = true",
    [session.uid],
  );
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

/** The current address, so a sign-in can bring the reader back to it. */
export async function currentPath(): Promise<string> {
  const h = await headers();
  const path = h.get("x-law-path") ?? "/";
  return path.startsWith("/") ? path : "/";
}

export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (actor) return actor;
  const next = await currentPath();
  redirect(`/login/?next=${encodeURIComponent(next)}`);
}

export async function signInCookie(userId: number): Promise<void> {
  const jar = await cookies();
  const expiresAt = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  jar.set(SESSION_COOKIE, encodeSession(userId, expiresAt), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  });
}

export async function signOutCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** The caller's address, for the audit log. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  const ip = (forwarded ? forwarded.split(",")[0].trim() : h.get("x-real-ip") ?? "").trim();
  return ip.length > 45 ? ip.slice(0, 45) : ip;
}

// ---------------------------------------------------------------------------
// Per-record permission checks, the same rules as Security/Auth.cs.
// ---------------------------------------------------------------------------
export async function canViewCase(actor: Actor, caseId: number): Promise<boolean> {
  if (actor.role === "owner" || actor.role === "secretary") return true;
  return isOnCase(actor.id, caseId);
}

/** The secretary sees names and hearings, never document bodies. */
export async function canOpenDocuments(actor: Actor, caseId: number): Promise<boolean> {
  if (actor.role === "owner") return true;
  if (actor.role === "lawyer") return isOnCase(actor.id, caseId);
  return false;
}

/** Hearings, events, documents: the lawyers on the case, and the owner. */
export async function canEditCase(actor: Actor, caseId: number): Promise<boolean> {
  if (actor.role === "owner") return true;
  if (actor.role === "lawyer") return isOnCase(actor.id, caseId);
  return false;
}

/** The secretary runs the calendar, so she may book on any case. */
export async function canBookHearing(actor: Actor, caseId: number): Promise<boolean> {
  if (actor.role === "secretary") return true;
  return canEditCase(actor, caseId);
}
