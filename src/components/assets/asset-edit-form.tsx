"use client";

import { useActionState } from "react";
import { updateAssetAction } from "@/app/(studio)/assets/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { initialFormState } from "@/shared/schemas";

export function AssetEditForm({
  assetId,
  defaults,
  projects,
}: {
  assetId: string;
  defaults: { title: string; tags: string; projectId: string };
  projects: { id: string; title: string }[];
}) {
  const [state, action, pending] = useActionState(updateAssetAction, initialFormState);
  const value = (key: keyof typeof defaults) => state.values?.[key] ?? defaults[key];
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="assetId" value={assetId} />
      <FormMessage ok={state.ok} message={state.message} />
      <Field label="Title" htmlFor="asset-title" error={errors.title}>
        <Input name="title" required maxLength={200} defaultValue={value("title")} />
      </Field>
      <Field label="Tags" htmlFor="asset-tags" hint="Comma-separated: letters, numbers and dashes. Up to 20." error={errors.tags}>
        <Input name="tags" maxLength={500} defaultValue={value("tags")} placeholder="hero, night, rooftop" />
      </Field>
      <Field label="Project" htmlFor="asset-project" error={errors.projectId}>
        <Select name="projectId" defaultValue={value("projectId")}>
          <option value="">Unsorted (no project)</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
