"use client";

import { useActionState, useState } from "react";
import { cn } from "@/lib/cn";
import { type FormState, initialFormState } from "@/shared/schemas";
import { Button, type ButtonProps } from "./button";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * A single button that runs a Server Action and reports failure inline. With `confirm`, the first
 * click asks for confirmation in place instead of opening a browser dialog.
 */
export function ActionButton({
  action,
  children,
  pendingLabel,
  confirm,
  variant,
  size = "sm",
  className,
  showSuccess = false,
}: {
  action: Action;
  children: React.ReactNode;
  pendingLabel?: string;
  confirm?: { prompt: string; label: string };
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  showSuccess?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    const result = await action(prev, formData);
    setConfirming(false);
    return result;
  }, initialFormState);

  return (
    <form action={formAction} className={cn("flex flex-col items-start gap-1.5", className)}>
      {confirm && confirming && !pending ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-fg-muted">{confirm.prompt}</span>
          <Button type="submit" size={size} variant="danger">
            {confirm.label}
          </Button>
          <Button size={size} variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      ) : confirm && !pending ? (
        <Button size={size} variant={variant} onClick={() => setConfirming(true)}>
          {children}
        </Button>
      ) : (
        <Button type="submit" size={size} variant={variant} disabled={pending}>
          {pending && pendingLabel ? pendingLabel : children}
        </Button>
      )}
      {state.message && (!state.ok || showSuccess) ? (
        <p role={state.ok ? "status" : "alert"} className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
