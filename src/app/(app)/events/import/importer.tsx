"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Download, Upload } from "lucide-react";
import { commitImport, previewImport, type PreviewResult } from "@/app/actions/import";
import { Badge, Card } from "@/components/ui";
import { formatAed } from "@/lib/calc/money";

export function Importer() {
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [done, setDone] = useState<{ imported: number; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    setDone(null);
    start(async () => {
      const r = await previewImport(data);
      if (r.error) {
        setError(r.error);
        setPreview(null);
      } else setPreview(r);
    });
  }

  function onConfirm() {
    if (!preview?.rows) return;
    setError(null);
    start(async () => {
      const r = await commitImport(preview.rows!);
      if (r.error) setError(r.error);
      else {
        setDone({ imported: r.imported ?? 0, skipped: r.skipped ?? 0 });
        setPreview(null);
      }
    });
  }

  const results = preview?.results ?? [];
  const ok = results.filter((r) => r.status === "ok").length;
  const errors = results.filter((r) => r.status === "error").length;
  const dups = results.filter((r) => r.status === "duplicate").length;

  return (
    <div className="space-y-4">
      <Card title="1. Download the template">
        <p className="mb-3 text-sm text-muted">One row per past event. Leave unknown values empty; amounts in AED. An instructions sheet is included.</p>
        {/* A plain link is right here: it downloads a file rather than opening a page. */}
        <a href="/events/import/template" download className="btn-secondary"><Download size={16} aria-hidden /> Download Excel template</a>
      </Card>

      <Card title="2. Upload your file">
        <form onSubmit={onUpload} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="file" className="label">Filled-in template (.xlsx or .csv, up to 5 MB)</label>
            <input id="file" name="file" type="file" accept=".xlsx,.csv" required className="input file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1 file:text-accent" />
          </div>
          <button className="btn-primary" disabled={pending}><Upload size={16} aria-hidden /> {pending && !preview ? "Checking…" : "Check file"}</button>
        </form>
        <p className="mt-2 text-xs text-muted">Checking doesn&apos;t save anything. You&apos;ll see a preview first.</p>
      </Card>

      {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}

      {done && (
        <div role="status" className="rounded-xl bg-good-soft p-4 text-sm text-good">
          Imported {done.imported} event{done.imported === 1 ? "" : "s"}{done.skipped ? `; ${done.skipped} row${done.skipped === 1 ? "" : "s"} skipped` : ""}.{" "}
          <Link href="/events" className="font-medium underline">View events</Link>
        </div>
      )}

      {preview?.results && (
        <Card
          title="3. Review and import"
          action={
            <div className="flex flex-wrap gap-2">
              <Badge tone="good">{ok} ready</Badge>
              {dups > 0 && <Badge tone="neutral">{dups} already recorded</Badge>}
              {errors > 0 && <Badge tone="bad">{errors} with errors</Badge>}
            </div>
          }
        >
          {preview.ignoredColumns && preview.ignoredColumns.length > 0 && (
            <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Ignored columns (not in the template): {preview.ignoredColumns.join(", ")}</p>
          )}
          <div className="overflow-x-auto">
            <table className="table-basic">
              <thead>
                <tr><th>Row</th><th>Status</th><th>Event</th><th>Venue</th><th className="text-right">People</th><th className="text-right">Cost</th><th>Notes</th></tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.row}>
                    <td className="tabular-nums">{r.row}</td>
                    <td>
                      {r.status === "ok" && <Badge tone="good">Ready</Badge>}
                      {r.status === "duplicate" && <Badge tone="neutral">Skip</Badge>}
                      {r.status === "error" && <Badge tone="bad">Fix</Badge>}
                    </td>
                    <td>{r.data ? r.data.name : <span className="text-muted">—</span>}</td>
                    <td>
                      {r.data?.venueName ?? <span className="text-muted">—</span>}
                      {r.venueMatch === "existing" && <div className="text-xs text-muted">matches a venue in the library</div>}
                      {r.venueMatch === "new" && r.data && <div className="text-xs text-muted">new venue{r.data.exclude ? ", will be excluded" : ""}</div>}
                    </td>
                    <td className="text-right tabular-nums">{r.data?.participants ?? "—"}</td>
                    <td className="text-right whitespace-nowrap tabular-nums">{r.data?.totalCostAed != null ? formatAed(r.data.totalCostAed, { decimals: 0 }) : "—"}</td>
                    <td className="text-sm">
                      {r.errors.map((e) => <div key={e} className="text-bad">{e}</div>)}
                      {r.warnings.map((w) => <div key={w} className="text-muted">{w}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">{errors > 0 ? "Rows with errors will be skipped. Fix them in Excel and upload again to include them." : "Everything looks good."}</p>
            <button onClick={onConfirm} className="btn-primary" disabled={pending || ok === 0}>
              {pending ? "Importing…" : `Import ${ok} event${ok === 1 ? "" : "s"}`}
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
