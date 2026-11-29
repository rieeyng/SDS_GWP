"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { sessions, users } from "@/lib/db/schema";
import { hashPassword, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { FormState } from "./types";

const inviteSchema = z.object({
  name: z.string().trim().min(2, "Enter the person's name."),
  email: z.email("Enter a valid email."),
  role: z.enum(["admin", "organizer", "viewer"]),
  password: z.string().min(10, "Temporary password must be at least 10 characters."),
});

export async function inviteUser(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser(["admin"]);
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const db = await getDb();
  const email = parsed.data.email.toLowerCase();
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) return { error: "A user with this email already exists." };
  const [u] = await db
    .insert(users)
    .values({
      name: parsed.data.name,
      email,
      role: parsed.data.role,
      passwordHash: await hashPassword(parsed.data.password),
    })
    .returning();
  await audit(me.id, "user_invited", { type: "user", id: u.id }, { email, role: u.role });
  revalidatePath("/users");
  return { ok: true, message: `${u.name} can now log in with the temporary password you set.` };
}

export async function updateUser(formData: FormData) {
  const me = await requireUser(["admin"]);
  const id = String(formData.get("id"));
  const role = z.enum(["admin", "organizer", "viewer"]).parse(formData.get("role"));
  const active = formData.get("active") === "on";
  if (id === me.id && (role !== "admin" || !active)) return; // can't lock yourself out
  const db = await getDb();
  await db.update(users).set({ role, active, updatedAt: new Date() }).where(eq(users.id, id));
  if (!active) await db.delete(sessions).where(eq(sessions.userId, id));
  await audit(me.id, "user_updated", { type: "user", id }, { role, active });
  revalidatePath("/users");
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser(["admin"]);
  const id = String(formData.get("id"));
  const password = String(formData.get("password") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters." };
  const db = await getDb();
  await db.update(users).set({ passwordHash: await hashPassword(password), updatedAt: new Date() }).where(eq(users.id, id));
  await db.delete(sessions).where(eq(sessions.userId, id));
  await audit(me.id, "password_reset", { type: "user", id });
  return { ok: true, message: "Password updated. They'll need to log in again." };
}
