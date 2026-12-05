"use client";

import { useActionState } from "react";
import { updateProfileAction } from "@/app/(studio)/settings/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { initialFormState } from "@/shared/schemas";

export function ProfileForm({ defaults }: { defaults: { displayName: string; defaultBudget: string } }) {
  const [state, action, pending] = useActionState(updateProfileAction, initialFormState);
  const value = (key: keyof typeof defaults) => state.values?.[key] ?? defaults[key];
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage ok={state.ok} message={state.message} />
      <Field label="Display name" htmlFor="displayName" error={errors.displayName}>
        <Input name="displayName" maxLength={80} autoComplete="nickname" defaultValue={value("displayName")} />
      </Field>
      <Field
        label="Default project budget (USD)"
        htmlFor="defaultBudget"
        hint="Optional. Suggested cap for new projects once paid stages exist."
        error={errors.defaultBudget}
      >
        <Input name="defaultBudget" inputMode="decimal" placeholder="25.00" defaultValue={value("defaultBudget")} />
      </Field>
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}
