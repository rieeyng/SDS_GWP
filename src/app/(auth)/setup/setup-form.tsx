"use client";

import { useFormAction } from "@/components/use-form-action";
import { setupFirstAdmin } from "@/app/actions/auth";
import { FormMessage } from "@/components/ui";

export function SetupForm() {
  const { state, pending, onSubmit } = useFormAction(setupFirstAdmin);
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-border bg-surface p-6">
      <div>
        <label htmlFor="code" className="label">Setup code</label>
        <input id="code" name="code" type="password" required className="input" autoComplete="off" />
        <p className="hint">The SETUP_CODE value from Netlify&apos;s environment variables.</p>
      </div>
      <div>
        <label htmlFor="name" className="label">Your name</label>
        <input id="name" name="name" required className="input" autoComplete="name" />
      </div>
      <div>
        <label htmlFor="email" className="label">Work email</label>
        <input id="email" name="email" type="email" required className="input" autoComplete="email" />
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <input id="password" name="password" type="password" minLength={10} required className="input" autoComplete="new-password" />
        <p className="hint">At least 10 characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="label">Confirm password</label>
        <input id="confirm" name="confirm" type="password" minLength={10} required className="input" autoComplete="new-password" />
      </div>
      <FormMessage state={state} />
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Creating…" : "Create Admin account"}
      </button>
    </form>
  );
}
