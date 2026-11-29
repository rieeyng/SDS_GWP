import type { ReactNode } from "react";
import { formatAed, formatUsd, aedToUsd } from "@/lib/calc/money";

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-border bg-surface p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type Tone = "neutral" | "accent" | "good" | "warn" | "bad" | "info";
const toneClass: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
};

export function Badge({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", toneClass[tone])}>
      {children}
    </span>
  );
}

/**
 * Shows where a fact came from. Every price, contact or capacity in the app
 * carries one of these, so verified facts are never confused with estimates.
 */
export type SourceKind = "verified" | "website" | "estimate" | "ask";
const sourceInfo: Record<SourceKind, { label: string; tone: Tone; title: string }> = {
  verified: { label: "Verified", tone: "good", title: "Confirmed by the supplier or a reliable directory" },
  website: { label: "From website", tone: "info", title: "Published on the venue's own website — needs supplier confirmation" },
  estimate: { label: "Estimate", tone: "warn", title: "Calculated or estimated by the app — not confirmed" },
  ask: { label: "Ask supplier", tone: "neutral", title: "Not found — ask the supplier" },
};
export function SourceBadge({ kind }: { kind: SourceKind }) {
  const s = sourceInfo[kind];
  return (
    <Badge tone={s.tone} title={s.title}>
      {s.label}
    </Badge>
  );
}

/** An amount in AED with the USD equivalent underneath. */
export function Money({ aed, usdToAed, size = "md" }: { aed: number | null | undefined; usdToAed: number; size?: "md" | "lg" }) {
  return (
    <span className="inline-flex flex-col">
      <span className={cn("font-semibold tabular-nums", size === "lg" ? "text-2xl" : "text-sm")}>{formatAed(aed)}</span>
      <span className="text-xs text-muted tabular-nums">{aed == null ? "" : formatUsd(aedToUsd(aed, usdToAed))}</span>
    </span>
  );
}

export function Stat({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1">{children}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A page whose feature arrives in a later phase. States what's coming — never shows fake data. */
export function ComingInPhase({ phase, title, points }: { phase: string; title: string; points: string[] }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface p-6">
      <Badge tone="accent">Coming in {phase}</Badge>
      <h2 className="mt-3 font-semibold">{title}</h2>
      <ul className="mt-3 space-y-1.5 text-sm text-muted">
        {points.map((p) => (
          <li key={p} className="flex gap-2">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-border" />
            <span>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FormMessage({ state }: { state?: { ok?: boolean; error?: string; message?: string } }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>;
  if (state.message) return <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{state.message}</p>;
  return null;
}
