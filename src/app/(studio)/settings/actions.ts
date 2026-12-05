"use server";

import { revalidatePath } from "next/cache";
import { actionFailure } from "@/server/action-result";
import { requireUser } from "@/server/auth";
import { updateProfile } from "@/server/services/profile";
import { type FormState, formErrorState, formValues, updateProfileSchema } from "@/shared/schemas";

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  const values = formValues(formData, ["displayName", "defaultBudget"]);
  const parsed = updateProfileSchema.safeParse({
    displayName: formData.get("displayName"),
    defaultBudget: formData.get("defaultBudget"),
  });
  if (!parsed.success) return formErrorState(parsed.error, values);
  try {
    await updateProfile(ctx.supabase, ctx.user.id, parsed.data);
  } catch (error) {
    return actionFailure(error, "Could not save your profile.", values);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile saved.", values };
}
