import { Ban, CircleCheck, CircleDashed, CirclePause, CircleX, Clock, LoaderCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatCount } from "@/shared/format";
import { formatShare, share } from "./scale";

export type DistributionStatus =
  | "completed"
  | "processing"
  | "queued"
  | "awaiting_approval"
  | "failed"
  | "cancelled"
  | "pending";

/** Segment order is part of the validated palette: neighbours in this order stay distinguishable. */
const ORDER: DistributionStatus[] = [
  "completed",
  "processing",
  "queued",
  "awaiting_approval",
  "failed",
  "cancelled",
  "pending",
];

const VIZ: Record<DistributionStatus, { fill: string; icon: LucideIcon; label: string }> = {
  completed: { fill: "bg-viz-completed", icon: CircleCheck, label: "Completed" },
  processing: { fill: "bg-viz-processing", icon: LoaderCircle, label: "Processing" },
  queued: { fill: "bg-viz-queued", icon: Clock, label: "Queued" },
  awaiting_approval: { fill: "bg-viz-awaiting", icon: CirclePause, label: "Awaiting approval" },
  failed: { fill: "bg-viz-failed", icon: CircleX, label: "Failed" },
  cancelled: { fill: "bg-viz-cancelled", icon: Ban, label: "Cancelled" },
  pending: { fill: "bg-viz-pending", icon: CircleDashed, label: "Not started" },
};

/**
 * One whole split by status: a thin segmented bar with the figures in a list beneath it. The list
 * is the readable form (icon + label + count + share for every part), so the bar carries no text;
 * hovering a segment repeats its figures.
 */
export function StatusDistribution({
  title,
  counts,
  emptyLabel,
  className,
}: {
  title: string;
  counts: Partial<Record<DistributionStatus, number>>;
  emptyLabel: string;
  className?: string;
}) {
  const parts = ORDER.map((key) => ({ key, value: counts[key] ?? 0, ...VIZ[key] })).filter((p) => p.value > 0);
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const summary = parts.map((p) => `${formatCount(p.value)} ${p.label.toLowerCase()}`).join(", ");

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm text-fg">{title}</h3>
        <p className="tabular text-xs text-fg-subtle">{formatCount(total)} total</p>
      </div>

      {total === 0 ? (
        <>
          <div aria-hidden className="h-2 rounded-full bg-white/[0.05]" />
          <p className="text-xs text-fg-subtle">{emptyLabel}</p>
        </>
      ) : (
        <>
          <div role="img" aria-label={`${title}: ${summary}`} className="flex h-2 w-full gap-0.5">
            {parts.map((p) => (
              <div
                key={p.key}
                className={cn("group relative h-full min-w-1 rounded-full", p.fill)}
                style={{ flexGrow: p.value, flexBasis: 0 }}
              >
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-md border border-line-strong bg-ink-850 px-2 py-1 text-xs whitespace-nowrap text-fg opacity-0 shadow-panel transition-opacity group-hover:opacity-100">
                  <strong className="font-semibold">{formatCount(p.value)}</strong>{" "}
                  <span className="text-fg-muted">{p.label.toLowerCase()}</span>
                </span>
              </div>
            ))}
          </div>
          <ul className="flex flex-col">
            {parts.map(({ key, label, icon: Icon, fill, value }) => (
              <li key={key} className="flex items-center gap-2.5 py-1 text-xs">
                <span aria-hidden className={cn("size-2 shrink-0 rounded-[2px]", fill)} />
                <Icon aria-hidden className="size-3.5 shrink-0 text-fg-subtle" />
                <span className="flex-1 text-fg-muted">{label}</span>
                <span className="tabular text-fg">{formatCount(value)}</span>
                <span className="tabular w-9 text-right text-fg-subtle">{formatShare(share(value, total))}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
