import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import type { AssetStatus, EpisodeStatus, JobStatus, StageStatus } from "@/shared/domain";
import {
  ASSET_STATUS_LABELS,
  EPISODE_STATUS_LABELS,
  JOB_STATUS_LABELS,
  STAGE_STATUS_LABELS,
} from "@/shared/domain";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-xs border px-1.5 py-0.5 font-mono text-[10.5px] leading-none tracking-wide uppercase whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "border-line-strong bg-white/[0.03] text-fg-muted",
        ember: "border-ember-500/30 bg-ember-950 text-ember-300",
        arc: "border-arc-500/30 bg-arc-950 text-arc-300",
        success: "border-success/25 bg-success-bg text-success",
        warning: "border-warning/25 bg-warning-bg text-warning",
        danger: "border-danger/30 bg-danger-bg text-danger",
        faint: "border-transparent bg-transparent text-fg-subtle",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export function Badge({
  className,
  tone,
  dot,
  pulse,
  children,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { dot?: boolean; pulse?: boolean }) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot ? (
        <span aria-hidden className={cn("size-1.5 rounded-full bg-current", pulse && "animate-pulse-soft")} />
      ) : null}
      {children}
    </span>
  );
}

const STATUS_TONES: Record<StageStatus | JobStatus | EpisodeStatus, BadgeTone> = {
  pending: "faint",
  draft: "neutral",
  queued: "neutral",
  processing: "arc",
  in_production: "arc",
  awaiting_approval: "warning",
  completed: "success",
  failed: "danger",
  cancelled: "faint",
  archived: "faint",
};

// Assets have their own map: an asset that is "pending" is being analysed right now.
const ASSET_TONES: Record<AssetStatus, BadgeTone> = {
  pending: "arc",
  ready: "neutral",
  approved: "success",
  rejected: "danger",
  archived: "faint",
  failed: "danger",
};

const LIVE = new Set(["processing", "in_production"]);

type StatusProps =
  | { kind: "stage"; status: StageStatus }
  | { kind: "job"; status: JobStatus }
  | { kind: "episode"; status: EpisodeStatus }
  | { kind: "asset"; status: AssetStatus };

function statusPresentation(props: StatusProps): { label: string; tone: BadgeTone; live: boolean } {
  switch (props.kind) {
    case "stage":
      return { label: STAGE_STATUS_LABELS[props.status], tone: STATUS_TONES[props.status], live: LIVE.has(props.status) };
    case "job":
      return { label: JOB_STATUS_LABELS[props.status], tone: STATUS_TONES[props.status], live: LIVE.has(props.status) };
    case "episode":
      return { label: EPISODE_STATUS_LABELS[props.status], tone: STATUS_TONES[props.status], live: LIVE.has(props.status) };
    case "asset":
      return { label: ASSET_STATUS_LABELS[props.status], tone: ASSET_TONES[props.status], live: props.status === "pending" };
  }
}

/** Status badge for stages, jobs, episodes and assets. One colour language across the whole app. */
export function StatusBadge({ className, ...props }: { className?: string } & StatusProps) {
  const { label, tone, live } = statusPresentation(props as StatusProps);
  return (
    <Badge tone={tone} dot pulse={live} className={className}>
      {label}
    </Badge>
  );
}
