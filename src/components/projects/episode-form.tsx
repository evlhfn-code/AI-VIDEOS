"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedChoice } from "@/components/ui/choice";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { TARGET_DURATIONS } from "@/shared/domain";
import { type FormState, initialFormState } from "@/shared/schemas";

const DURATION_OPTIONS = TARGET_DURATIONS.map((d) => ({ value: String(d), label: `${d}s` }));

export function EpisodeForm({
  action,
  projectId,
  defaultDuration,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  projectId: string;
  defaultDuration: number;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="projectId" value={projectId} />
      <FormMessage ok={state.ok} message={state.message} />
      <Field label="Episode title" htmlFor="episode-title" error={errors.title}>
        <Input name="title" required maxLength={160} defaultValue={state.values?.title} />
      </Field>
      <Field label="Synopsis" htmlFor="episode-synopsis" hint="Optional. What happens in this episode." error={errors.synopsis}>
        <Textarea name="synopsis" rows={3} maxLength={2000} defaultValue={state.values?.synopsis} />
      </Field>
      <SegmentedChoice
        name="targetDurationS"
        legend="Length"
        options={DURATION_OPTIONS}
        defaultValue={state.values?.targetDurationS ?? String(defaultDuration)}
        error={errors.targetDurationS}
      />
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Creating…" : "Create episode"}
      </Button>
    </form>
  );
}
