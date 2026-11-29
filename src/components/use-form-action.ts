"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { FormState } from "@/app/actions/types";

/**
 * Submits a form to a server action WITHOUT clearing what the user typed.
 * (React's built-in form actions reset every field after submit, which loses
 * the user's input when there's a validation error.)
 */
export function useFormAction(action: (prev: FormState, data: FormData) => Promise<FormState>) {
  const [state, setState] = useState<FormState>(undefined);
  const [pending, startTransition] = useTransition();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(async () => {
      setState(await action(state, data));
    });
  }
  return { state, pending, onSubmit };
}
