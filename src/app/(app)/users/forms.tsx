"use client";

import { useEffect, useRef } from "react";
import { useFormAction } from "@/components/use-form-action";
import { inviteUser, resetPassword } from "@/app/actions/users";
import { FormMessage } from "@/components/ui";

export function InviteForm() {
  const { state, pending, onSubmit } = useFormAction(inviteUser);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset(); // clear the form only after a successful add
  }, [state]);
  return (
    <form ref={ref} onSubmit={onSubmit} className="space-y-3">
      <div>
        <label htmlFor="inv-name" className="label">Name</label>
        <input id="inv-name" name="name" required className="input" />
      </div>
      <div>
        <label htmlFor="inv-email" className="label">Work email</label>
        <input id="inv-email" name="email" type="email" required className="input" />
      </div>
      <div>
        <label htmlFor="inv-role" className="label">Role</label>
        <select id="inv-role" name="role" defaultValue="organizer" className="input">
          <option value="organizer">Organizer</option>
          <option value="viewer">Viewer</option>
          <option value="admin">Admin</option>
        </select>
      </div>
      <div>
        <label htmlFor="inv-pw" className="label">Temporary password</label>
        <input id="inv-pw" name="password" type="text" minLength={10} required className="input" autoComplete="off" />
        <p className="hint">Share it with them privately; at least 10 characters.</p>
      </div>
      <FormMessage state={state} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Adding…" : "Add person"}</button>
    </form>
  );
}

export function ResetPasswordForm({ id }: { id: string }) {
  const { state, pending, onSubmit } = useFormAction(resetPassword);
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-muted hover:text-text">Reset password</summary>
      <form onSubmit={onSubmit} className="mt-2 flex flex-wrap gap-2">
        <input type="hidden" name="id" value={id} />
        <label className="sr-only" htmlFor={`pw-${id}`}>New password</label>
        <input id={`pw-${id}`} name="password" type="text" minLength={10} required placeholder="New temporary password" className="input w-auto flex-1" autoComplete="off" />
        <button className="btn-secondary" disabled={pending}>Set</button>
        <div className="w-full"><FormMessage state={state} /></div>
      </form>
    </details>
  );
}
