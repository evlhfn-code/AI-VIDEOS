"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedChoice } from "@/components/ui/choice";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { GENRES, TARGET_DURATIONS } from "@/shared/domain";
import { type FormState, initialFormState } from "@/shared/schemas";

export interface ProjectFormDefaults {
  title: string;
  concept: string;
  logline: string;
  genre: string;
  targetDurationS: string;
  tone: string;
  budget: string;
}

const EMPTY: ProjectFormDefaults = {
  title: "",
  concept: "",
  logline: "",
  genre: "dark_fantasy",
  targetDurationS: "60",
  tone: "",
  budget: "",
};

const DURATION_OPTIONS = TARGET_DURATIONS.map((d) => ({ value: String(d), label: `${d}s` }));

export function ProjectForm({
  action,
  defaults = EMPTY,
  mode,
  cancelHref,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaults?: ProjectFormDefaults;
  mode: "create" | "edit";
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  // After a failed submit React resets the fields; they reset to what the user typed.
  const value = (key: keyof ProjectFormDefaults) => state.values?.[key] ?? defaults[key];
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FormMessage ok={state.ok} message={state.message} />

      <Field label="Title" htmlFor="title" error={errors.title}>
        <Input name="title" required maxLength={120} defaultValue={value("title")} placeholder="The Last Lantern" />
      </Field>

      <Field
        label="Concept"
        htmlFor="concept"
        hint="One or two sentences: who it follows, what goes wrong, what is at stake."
        error={errors.concept}
      >
        <Textarea
          name="concept"
          required
          maxLength={2000}
          rows={4}
          defaultValue={value("concept")}
          placeholder="A disgraced lamplighter discovers the city's lights keep something out, and someone is switching them off."
        />
      </Field>

      {mode === "edit" ? (
        <Field
          label="Logline"
          htmlFor="logline"
          hint="Optional. The story engine (Milestone 2) can draft one; yours takes priority."
          error={errors.logline}
        >
          <Input name="logline" maxLength={300} defaultValue={value("logline")} />
        </Field>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Genre" htmlFor="genre" error={errors.genre}>
          <Select name="genre" required defaultValue={value("genre")}>
            {GENRES.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
        </Field>
        <SegmentedChoice
          name="targetDurationS"
          legend="Target length"
          options={DURATION_OPTIONS}
          defaultValue={value("targetDurationS")}
          error={errors.targetDurationS}
        />
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Tone" htmlFor="tone" hint="Optional, e.g. bleak, kinetic, darkly funny." error={errors.tone}>
          <Input name="tone" maxLength={120} defaultValue={value("tone")} />
        </Field>
        <Field
          label="Budget (USD)"
          htmlFor="budget"
          hint="Optional spend cap for provider calls on this project. Enforced once paid stages exist (Milestone 4)."
          error={errors.budget}
        >
          <Input name="budget" inputMode="decimal" placeholder="25.00" defaultValue={value("budget")} />
        </Field>
      </div>

      <div className="flex items-center gap-3 border-t border-line pt-6">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : mode === "create" ? "Create project" : "Save changes"}
        </Button>
        <Button asChild variant="ghost">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
