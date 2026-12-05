import { cn } from "@/lib/cn";

/** Loading placeholder with a slow shimmer. */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-shimmer rounded-md bg-[linear-gradient(90deg,var(--color-ink-800)_0%,var(--color-ink-750)_50%,var(--color-ink-800)_100%)] bg-[length:200%_100%]",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Thin progress meter. `value` is 0–1. The fill carries the state; the track is a faint step of
 * the same hue, so the whole bar reads as one meter.
 */
export function ProgressBar({
  value,
  tone = "ember",
  className,
  label,
}: {
  value: number;
  tone?: "ember" | "arc" | "success" | "danger";
  className?: string;
  label?: string;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const { fill, track } = {
    ember: { fill: "bg-viz-series", track: "bg-ember-500/15" },
    arc: { fill: "bg-viz-processing", track: "bg-arc-500/15" },
    success: { fill: "bg-viz-completed", track: "bg-success/15" },
    danger: { fill: "bg-viz-failed", track: "bg-danger/15" },
  }[tone];
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className={cn("h-1 w-full overflow-hidden rounded-full", track, className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-700 ease-out-expo", fill)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-line-strong px-6 py-10 text-center",
        className,
      )}
    >
      {icon ? <div className="text-fg-subtle [&_svg]:size-6">{icon}</div> : null}
      <div className="space-y-1">
        <p className="text-sm font-medium text-fg">{title}</p>
        {description ? <p className="mx-auto max-w-sm text-xs leading-relaxed text-fg-subtle">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

/**
 * Stat tile: sentence-case label, value in the UI sans (proportional figures read tighter at
 * this size than tabular ones), optional detail line.
 */
export function Stat({
  label,
  value,
  detail,
  className,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="text-[1.75rem] leading-none font-semibold tracking-tight text-fg">{value}</p>
      {detail ? <p className="text-xs text-fg-subtle">{detail}</p> : null}
    </div>
  );
}

export function ErrorNotice({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-4 py-3">
      <p className="text-sm font-medium text-danger">{title}</p>
      <p className="mt-1 font-mono text-xs break-words text-danger/80">{message}</p>
    </div>
  );
}
