"use client";

import { useState, useTransition } from "react";
import { testClaudeConnection } from "@/app/actions/settings";

export function TestConnectionButton() {
  const [r, setR] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <button type="button" className="btn-secondary" disabled={pending} onClick={() => start(async () => setR(await testClaudeConnection()))}>
        {pending ? "Testing…" : "Test connection"}
      </button>
      {r && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${r.ok ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}>{r.message}</p>}
    </div>
  );
}
