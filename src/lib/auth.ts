/**
 * Logins and permissions.
 *
 * - Passwords are stored only as bcrypt hashes.
 * - A login creates a random session token kept in an http-only cookie; the
 *   database stores only a SHA-256 hash of it, so a database leak can't be
 *   used to log in.
 * - Every protected page and every server action calls requireUser(), which
 *   checks the session ON THE SERVER — hidden buttons are never the only guard.
 */
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { getDb } from "./db/client";
import { sessions, users } from "./db/schema";

export const SESSION_COOKIE = "awp_session";
const SESSION_DAYS = 14;

export type Role = "admin" | "organizer" | "viewer";
export type CurrentUser = { id: string; name: string; email: string; role: Role };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSession(userId: string) {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** Returns the logged-in user, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date())));
  const u = rows[0];
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

/** Use at the top of every protected page / action. Redirects to login if needed. */
export async function requireUser(allowed?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (allowed && !allowed.includes(user.role)) redirect("/?denied=1");
  return user;
}

export const canEdit = (u: Pick<CurrentUser, "role">) => u.role === "admin" || u.role === "organizer";
export const isAdmin = (u: Pick<CurrentUser, "role">) => u.role === "admin";

export async function countUsers() {
  const db = await getDb();
  const rows = await db.select({ id: users.id }).from(users).limit(1);
  return rows.length;
}
