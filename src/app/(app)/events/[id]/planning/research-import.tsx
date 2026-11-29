"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Check, Copy, RefreshCw, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { addSignal, commitResearch, previewResearch, saveTasteNotes, type ResearchPreviewRow } from "@/app/actions/planning";
import { extractJson } from "@/lib/research";
import { formatAed } from "@/lib/calc/money";
import { Badge, SourceBadge, cn } from "@/components/ui";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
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

/**
 * Shows researched venues for review: nothing is saved until "Add to comparison".
 * Each suggestion can be marked "More like this" or "Not for us" (hidden, and
 * remembered so future research avoids similar places).
 */
export function ResearchReview({ eventId, text, onCommitted }: { eventId: string; text: string; onCommitted: (msg: string) => void }) {
  const [rows, setRows] = useState<ResearchPreviewRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [liked, setLiked] = useState<Set<number>>(new Set());
  const [pending, start] = useTransition();

  // The parent gives this component a new `key` for each new text, so state starts fresh.
  useEffect(() => {
    if (!text.trim()) return;
    start(async () => {
      const r = await previewResearch(eventId, text);
      if (r.error) setError(r.error);
      else setRows(r.rows);
    });
  }, [eventId, text]);

  const visible = rows?.filter((r) => !hidden.has(r.index)) ?? [];
  const ready = visible.filter((r) => r.status === "ok" && r.match !== "already").length;

  function signal(r: ResearchPreviewRow, kind: "like" | "dislike") {
    if (!r.venue) return;
    if (kind === "dislike") setHidden(new Set(hidden).add(r.index));
    else setLiked(new Set(liked).add(r.index));
    void addSignal({ eventId, kind, name: r.venue.name, descriptor: r.venue.type ?? r.venue.categories[0] ?? null });
  }

  function commit() {
    // Only the suggestions still shown are added.
    let data: unknown;
    try {
      data = extractJson(text);
    } catch {
      return setError("Couldn't read the suggestions again.");
    }
    const list = (Array.isArray(data) ? data : (data as { venues?: unknown[] }).venues) ?? [];
    const keep = JSON.stringify({ venues: list.filter((_, i) => !hidden.has(i)) });
    start(async () => {
      const r = await commitResearch(eventId, keep);
      if (r.error) setError(r.error);
      else {
        setRows(null);
        onCommitted(`Added ${r.added} option${r.added === 1 ? "" : "s"} to the comparison.`);
      }
    });
  }

  if (error) return <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>;
  if (!rows) return pending ? <p className="text-sm text-muted">Checking the suggestions…</p> : null;

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {visible.map((r) => (
          <li key={r.index} className={cn("p-3 text-sm", liked.has(r.index) && "bg-good-soft/40")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.venue?.name ?? r.name}</span>
                  {r.status === "error" ? <Badge tone="bad">Not accepted</Badge> : <Badge tone={MATCH[r.match].tone}>{MATCH[r.match].label}</Badge>}
                  {r.venue?.type && <Badge>{r.venue.type}</Badge>}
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
                    {r.venue.sourceUrls[0] && (
                      <a href={r.venue.sourceUrls[0]} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                        Source{r.venue.sourceUrls.length > 1 ? ` (+${r.venue.sourceUrls.length - 1})` : ""}
                      </a>
                    )}
                  </div>
                )}
                {r.venue?.whyItFits && r.status === "ok" && <p className="mt-1">{r.venue.whyItFits}</p>}
                {r.errors.map((e) => <div key={e} className="mt-1 text-bad">{e}</div>)}
                {r.warnings.map((w) => <div key={w} className="mt-1 text-muted">{w}</div>)}
              </div>
              {r.status === "ok" && r.venue && (
                <div className="flex gap-1">
                  <button type="button" onClick={() => signal(r, "like")} disabled={liked.has(r.index)} className="btn-ghost px-2 py-1 text-xs" title="More like this">
                    <ThumbsUp size={14} aria-hidden /> {liked.has(r.index) ? "Liked" : "More like this"}
                  </button>
                  <button type="button" onClick={() => signal(r, "dislike")} className="btn-ghost px-2 py-1 text-xs" title="Not for us">
                    <ThumbsDown size={14} aria-hidden /> Not for us
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {hidden.size > 0 && <p className="text-xs text-muted">{hidden.size} hidden as “Not for us”. Future research will avoid similar places.</p>}
      <div className="flex justify-end">
        <button type="button" onClick={commit} disabled={!ready || pending} className="btn-primary">
          {pending ? "Adding…" : `Add ${ready} to comparison`}
        </button>
      </div>
    </div>
  );
}

/** Copy/paste route (works without an API key). */
export function ResearchImport({ eventId, brief }: { eventId: string; brief: string }) {
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>Copy the research brief below. It contains this event&apos;s requirements, budget, what you liked or didn&apos;t, and the venues to avoid.</li>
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
      <button type="button" onClick={() => { setResult(null); setSubmitted(text); }} disabled={!text.trim()} className="btn-secondary">Check reply</button>
      {result && <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{result}</p>}
      {submitted && <ResearchReview key={submitted} eventId={eventId} text={submitted} onCommitted={(m) => { setResult(m); setSubmitted(""); setText(""); }} />}
    </div>
  );
}

type Focus = { kind: "category"; category: string } | { kind: "similar" };

/** One-click research with the Claude API (when ANTHROPIC_API_KEY is set on the server). */
export function AutoResearch({
  eventId,
  categories,
  tasteNotes,
  likedCount,
  startWithSimilar,
}: {
  eventId: string;
  categories: string[];
  tasteNotes: string;
  likedCount: number;
  startWithSimilar: boolean;
}) {
  const choices = useMemo(() => (categories.length ? categories : ["Team building", "Restaurants & dining"]), [categories]);
  const [picked, setPicked] = useState<string[]>(choices.slice(0, 2));
  const [similar, setSimilar] = useState(startWithSimilar && likedCount > 0);
  const [notes, setNotes] = useState(tasteNotes);
  const [log, setLog] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [resultText, setResultText] = useState("");
  const [seen, setSeen] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const focuses: Focus[] = [...(similar && likedCount ? [{ kind: "similar" as const }] : []), ...picked.map((c) => ({ kind: "category" as const, category: c }))].slice(0, 3);

  async function runOne(focus: Focus, skip: string[]): Promise<unknown[]> {
    const res = await fetch("/api/research/auto", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId, focus, skip }) });
    if (!res.ok || !res.body) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(j.error ?? `Request failed (${res.status}).`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let venues: unknown[] = [];
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line) as { type: string; text?: string; message?: string };
        if (msg.type === "progress" && msg.text) setLog((l) => [...l, msg.text!]);
        if (msg.type === "error") throw new Error(msg.message);
        if (msg.type === "result" && msg.text) {
          try {
            const data = extractJson(msg.text);
            venues = (Array.isArray(data) ? data : (data as { venues?: unknown[] }).venues) ?? [];
          } catch {
            throw new Error("Claude's answer couldn't be read this time. Try again.");
          }
        }
      }
    }
    return venues;
  }

  async function run(regenerate: boolean) {
    setRunning(true);
    setProblem(null);
    setDone(null);
    setResultText("");
    setLog([]);
    await saveTasteNotes(eventId, notes);
    const skip = regenerate ? [...seen] : [];
    const all: { name?: string }[] = [];
    let failures = 0;
    for (const f of focuses) {
      try {
        const found = (await runOne(f, [...skip, ...all.map((v) => String(v.name ?? ""))])) as { name?: string }[];
        for (const v of found) if (v?.name && !all.some((a) => a.name?.toLowerCase() === v.name!.toLowerCase())) all.push(v);
        setLog((l) => [...l, `Found ${found.length} suggestion${found.length === 1 ? "" : "s"}.`]);
      } catch (e) {
        failures++;
        setLog((l) => [...l, `Problem: ${(e as Error).message}`]);
      }
    }
    setSeen((s) => [...new Set([...s, ...all.map((v) => String(v.name))])]);
    if (all.length) setResultText(JSON.stringify({ venues: all }));
    else setProblem(failures ? "No suggestions came back. See the messages above." : "Claude didn't find new places matching everything. Try changing what you're looking for.");
    setRunning(false);
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="ar-notes" className="label">What are you looking for? (in your own words)</label>
        <textarea
          id="ar-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="input"
          placeholder="e.g. Something active and hands-on, not just a restaurant. Good value for money. Halal food."
        />
      </div>
      <fieldset>
        <legend className="label">Search these themes (up to 3 per round)</legend>
        <div className="flex flex-wrap gap-2">
          {likedCount > 0 && (
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
              <input type="checkbox" className="sr-only" checked={similar} onChange={(e) => setSimilar(e.target.checked)} />
              <ThumbsUp size={14} aria-hidden /> More like what I liked
            </label>
          )}
          {choices.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
              <input type="checkbox" className="sr-only" checked={picked.includes(c)} onChange={(e) => setPicked(e.target.checked ? [...picked, c] : picked.filter((x) => x !== c))} />
              {c}
            </label>
          ))}
        </div>
        {focuses.length === 0 && <p className="hint">Choose at least one theme.</p>}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => run(false)} disabled={running || !focuses.length} className="btn-primary">
          <Sparkles size={16} aria-hidden /> {running ? "Researching…" : "Find suggestions"}
        </button>
        {seen.length > 0 && (
          <button type="button" onClick={() => run(true)} disabled={running || !focuses.length} className="btn-secondary">
            <RefreshCw size={16} aria-hidden /> Regenerate (new places)
          </button>
        )}
      </div>
      <p className="text-xs text-muted">Each theme takes about 20–50 seconds and a few web searches. Suggestions are checked before anything is saved.</p>
      {log.length > 0 && (
        <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-surface-2 p-3 text-xs text-muted" aria-live="polite">
          {log.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
      {problem && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{problem}</p>}
      {done && <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-good">{done}</p>}
      {resultText && <ResearchReview key={resultText} eventId={eventId} text={resultText} onCommitted={(m) => { setDone(m); setResultText(""); }} />}
    </div>
  );
}
