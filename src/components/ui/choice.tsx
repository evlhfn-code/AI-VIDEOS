import { cn } from "@/lib/cn";

/**
 * Segmented single choice built from native radio inputs: keyboard arrows, form submission and
 * reset all work as with any radio group.
 */
export function SegmentedChoice({
  name,
  legend,
  options,
  defaultValue,
  error,
  hint,
}: {
  name: string;
  legend: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  error?: string[] | string;
  hint?: React.ReactNode;
}) {
  const message = Array.isArray(error) ? error[0] : error;
  const describedBy = message ? `${name}-error` : hint ? `${name}-hint` : undefined;
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={describedBy} aria-invalid={message ? true : undefined}>
      <legend className="mb-1.5 text-xs font-medium text-fg-muted">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-md border border-line-strong bg-ink-950/60 p-1">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={option.value === defaultValue}
              className="peer sr-only"
            />
            <span
              className={cn(
                "flex h-7 cursor-pointer items-center justify-center rounded-sm text-sm text-fg-muted transition-colors",
                "hover:text-fg peer-checked:bg-ink-700 peer-checked:text-fg peer-checked:shadow-[0_1px_0_0_rgb(255_255_255/0.06)_inset]",
                "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-ember-500",
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {message ? (
        <p id={`${name}-error`} className="text-xs text-danger">
          {message}
        </p>
      ) : hint ? (
        <p id={`${name}-hint`} className="text-xs text-fg-subtle">
          {hint}
        </p>
      ) : null}
    </fieldset>
  );
}
