"use client";

import { useState, useTransition } from "react";
import { Check, Copy } from "lucide-react";
import { commitResearch, previewResearch, type ResearchPreviewRow } from "@/app/actions/planning";
import { formatAed } from "@/lib/calc/money";
import { Badge, SourceBadge } from "@/components/ui";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for browsers that block the clipboard API
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  }
  return (
    <button type="button" onClick={copy} className="btn-secondary">
      {done ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {done ? "Copied" : label}
    </button>
  );
}

const MATCH: Record<ResearchPreviewRow["match"], { label: string; tone: "neutral" | "info" | "warn" | "good" }> = {
  new: { label: "New venue", tone: "good" },
  library: { label: "In venue library", tone: "info" },
  excluded: { label: "Visited before", tone: "warn" },
  already: { label: "Already added", tone: "neutral" },
};

export function ResearchImport({ eventId, brief }: { eventId: string; brief: string }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ResearchPreviewRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = rows?.filter((r) => r.status === "ok" && r.match !== "already").length ?? 0;

  function check() {
    setError(null);
    setResult(null);
    start(async () => {
      const r = await previewResearch(eventId, text);
      if (r.error) {
        setError(r.error);
        setRows(null);
      } else setRows(r.rows);
    });
  }
  function commit() {
    start(async () => {
      const r = await commitResearch(eventId, text);
      if (r.error) setError(r.error);
      else {
        setResult(`Added ${r.added} option${r.added === 1 ? "" : "s"} to the comparison.`);
        setRows(null);
        setText("");
      }
    });
  }

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>Copy the research brief below. It contains this event&apos;s requirements, the budget and the venues to avoid.</li>
        <li>Paste it into a new chat at claude.ai and send it. Claude searches the web and replies with a list.</li>
        <li>Copy Claude&apos;s whole reply, paste it in the box below, and check it.</li>
      </ol>
      <details className="rounded-lg border border-border">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Show the research brief</summary>
        <pre className="max-h-72 overflow-auto border-t border-border bg-surface-2 p-3 text-xs whitespace-pre-wrap">{brief}</pre>
      </details>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={brief} label="Copy research brief" />
        <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="btn-secondary">Open claude.ai</a>
      </div>
      <div>
        <label htmlFor="ri-text" className="label">Paste Claude&apos;s reply</label>
        <textarea id="ri-text" value={text} onChange={(e) => setText(e.target.value)} rows={5} className="input font-mono text-xs" placeholder='{"venues": [ … ]}' />
      </div>
      <button type="button" onClick={check} disabled={!text.trim() || pending} className="btn-secondary">{pending && !rows ? "Checking…" : "Check reply"}</button>
      {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
      {result && <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{result}</p>}

      {rows && (
        <div className="space-y-3">
          <ul className="divide-y divide-border rounded-lg border border-border">
            {rows.map((r) => (
              <li key={r.index} className="p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.venue?.name ?? r.name}</span>
                  {r.status === "error" ? <Badge tone="bad">Not accepted</Badge> : <Badge tone={MATCH[r.match].tone}>{MATCH[r.match].label}</Badge>}
                </div>
                {r.venue && r.status === "ok" && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                    {r.venue.area && <span>{r.venue.area}</span>}
                    {r.venue.pricePerPersonAed != null ? (
                      <span className="inline-flex items-center gap-1">
                        {formatAed(r.venue.pricePerPersonAed, { decimals: 0 })} pp{r.venue.priceBasis === "plus_plus" ? " ++" : ""}
                        <SourceBadge kind={r.venue.priceIsEstimate ? "estimate" : "website"} />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">Price <SourceBadge kind="ask" /></span>
                    )}
                    {r.venue.capacityMax != null && <span>up to {r.venue.capacityMax} people</span>}
                    <span>{r.venue.sourceUrls.length} source{r.venue.sourceUrls.length === 1 ? "" : "s"}</span>
                  </div>
                )}
                {r.errors.map((e) => <div key={e} className="mt-1 text-bad">{e}</div>)}
                {r.warnings.map((w) => <div key={w} className="mt-1 text-muted">{w}</div>)}
              </li>
            ))}
          </ul>
          <div className="flex justify-end">
            <button type="button" onClick={commit} disabled={!ready || pending} className="btn-primary">
              {pending ? "Adding…" : `Add ${ready} to comparison`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
