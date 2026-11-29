"use client";

import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { createPlannedEvent } from "@/app/actions/planning";
import { useFormAction } from "@/components/use-form-action";
import { Card, FormMessage, cn } from "@/components/ui";
import { RequirementsFields, STEP_TITLES, type FareModel, type RequirementDefaults } from "./requirements-fields";

export function PlanWizard({ d, fare }: { d: RequirementDefaults; fare: FareModel }) {
  const { state, pending, onSubmit } = useFormAction(createPlannedEvent);
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLFormElement>(null);
  const last = STEP_TITLES.length - 1;

  /** Checks only the fields on the visible step before moving on. */
  function next() {
    const visible = ref.current?.querySelector<HTMLFieldSetElement>(`fieldset[aria-label="${STEP_TITLES[step]}"]`);
    const inputs = visible ? Array.from(visible.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select, textarea")) : [];
    for (const i of inputs) if (!i.checkValidity()) return i.reportValidity();
    setStep((s) => Math.min(s + 1, last));
  }

  return (
    <form ref={ref} onSubmit={onSubmit} noValidate={false}>
      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Steps">
        {STEP_TITLES.map((t, i) => (
          <li key={t} aria-current={i === step ? "step" : undefined}>
            <button
              type="button"
              onClick={() => (i < step ? setStep(i) : undefined)}
              className={cn("flex w-full flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left text-xs sm:text-sm", i === step ? "border-accent bg-accent-soft text-accent" : i < step ? "border-good/30 text-good" : "border-border text-muted")}
            >
              <span className="flex items-center gap-1 font-medium">{i < step ? <Check size={14} aria-hidden /> : <span>{i + 1}.</span>}<span className="hidden sm:inline">{t}</span></span>
              <span className="sm:hidden">{t.split(" ")[0]}</span>
            </button>
          </li>
        ))}
      </ol>
      <Card title={STEP_TITLES[step]}>
        <RequirementsFields d={d} fare={fare} step={step} />
        <div className="mt-6 space-y-3">
          <FormMessage state={state} />
          <div className="flex justify-between gap-2">
            <button type="button" className="btn-secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</button>
            {/* Distinct keys make React swap in a NEW button, so the click that moves
                to the last step can never be treated as "submit". */}
            {step < last ? (
              <button key="next" type="button" className="btn-primary" onClick={next}>Next</button>
            ) : (
              <button key="submit" type="submit" className="btn-primary" disabled={pending}>{pending ? "Creating…" : "Create event and start research"}</button>
            )}
          </div>
        </div>
      </Card>
    </form>
  );
}
