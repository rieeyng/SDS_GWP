"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import {
  countUsers,
  createSession,
  destroySession,
  getCurrentUser,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { FormState } from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const ok = user && user.active && (await verifyPassword(password, user.passwordHash));
  if (!ok) {
    await sleep(600); // slows down password guessing
    await audit(user?.id ?? null, "login_failed", { type: "user" }, { email });
    return { error: "Email or password is incorrect." };
  }
  await createSession(user.id);
  await audit(user.id, "login", { type: "user", id: user.id });
  redirect("/");
}

export async function logout() {
  const user = await getCurrentUser();
  await destroySession();
  if (user) await audit(user.id, "logout", { type: "user", id: user.id });
  redirect("/login");
}

const setupSchema = z
  .object({
    code: z.string().min(1, "Enter the setup code."),
    name: z.string().trim().min(2, "Enter your name."),
    email: z.email("Enter a valid email."),
    password: z.string().min(10, "Use at least 10 characters for the password."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The two passwords don't match.", path: ["confirm"] });

function codeMatches(given: string) {
  const expected = process.env.SETUP_CODE;
  if (!expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Creates the very first Admin. Only works while there are no users at all. */
export async function setupFirstAdmin(_prev: FormState, formData: FormData): Promise<FormState> {
  if ((await countUsers()) > 0) return { error: "Setup is already complete. Please log in." };
  if (!process.env.SETUP_CODE) {
    return { error: "SETUP_CODE is not configured on the server. Add it in Netlify's environment variables." };
  }
  const parsed = setupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  if (!codeMatches(parsed.data.code)) {
    await sleep(600);
    return { error: "The setup code is not correct." };
  }
  const db = await getDb();
  const [admin] = await db
    .insert(users)
    .values({
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      role: "admin",
      passwordHash: await hashPassword(parsed.data.password),
    })
    .returning();
  await audit(admin.id, "first_admin_created", { type: "user", id: admin.id });
  await createSession(admin.id);
  redirect("/");
}
