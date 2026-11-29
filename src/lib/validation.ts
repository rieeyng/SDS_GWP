import { z } from "zod";

/** Empty form fields become null; everything else is trimmed. */
const blankToNull = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v ?? null);

export const optText = (max = 2000) => z.preprocess(blankToNull, z.string().max(max, `Keep it under ${max} characters.`).nullable());

export const reqText = (label: string, max = 300) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(1, `${label} is required.`).max(max));

export const optNum = (label: string, min: number, max: number) =>
  z.preprocess(
    blankToNull,
    z.coerce.number({ error: `${label} must be a number.` }).min(min, `${label} must be at least ${min}.`).max(max, `${label} must be at most ${max}.`).nullable()
  );

export const optInt = (label: string, min: number, max: number) =>
  z.preprocess(
    blankToNull,
    z.coerce
      .number({ error: `${label} must be a number.` })
      .int(`${label} must be a whole number.`)
      .min(min, `${label} must be at least ${min}.`)
      .max(max, `${label} must be at most ${max}.`)
      .nullable()
  );

export const optDate = (label: string) =>
  z.preprocess(blankToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a date (YYYY-MM-DD).`).nullable());

export const optUrl = z.preprocess(
  (v) => {
    const t = blankToNull(v);
    if (typeof t === "string" && !/^https?:\/\//i.test(t)) return `https://${t}`;
    return t;
  },
  z.url("Website must be a valid address.").nullable()
);

export const optEmail = z.preprocess(blankToNull, z.email("Enter a valid email address.").nullable());

export const QUARTERS = ["Q1", "Q2", "Q3", "Q4"] as const;

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

export function firstError(e: z.ZodError) {
  return e.issues[0]?.message ?? "Please check the form.";
}
