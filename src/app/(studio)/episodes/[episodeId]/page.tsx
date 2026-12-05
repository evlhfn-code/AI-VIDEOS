import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Coins, Hand, Info } from "lucide-react";
import { RelativeTime } from "@/components/common/relative-time";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ProgressBar, Skeleton, Stat } from "@/components/ui/feedback";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { type StageRow, getEpisode } from "@/server/services/episodes";
import { getProject } from "@/server/services/projects";
import { PHASE_LABELS, STAGE_BY_KEY, type StagePhase, type StageStatus, stageProgress } from "@/shared/domain";
import { isUuid } from "@/shared/ids";

export const metadata: Metadata = { title: "Episode" };

const PHASES = Object.keys(PHASE_LABELS) as StagePhase[];

/** Timeline dot per stage status; same validated fills as the charts. */
const DOT: Record<StageStatus, string> = {
  pending: "bg-ink-950 ring-1 ring-inset ring-line-strong",
  queued: "bg-viz-queued",
  processing: "bg-viz-processing animate-pulse-soft",
  awaiting_approval: "bg-viz-awaiting",
  completed: "bg-viz-completed",
  failed: "bg-viz-failed",
  cancelled: "bg-viz-cancelled",
};

export default function EpisodePage({ params }: PageProps<"/episodes/[episodeId]">) {
  return (
    <Suspense fallback={<EpisodeSkeleton />}>
      <EpisodeView params={params} />
    </Suspense>
  );
}

async function EpisodeView({ params }: Pick<PageProps<"/episodes/[episodeId]">, "params">) {
  const { episodeId } = await params;
  if (!isUuid(episodeId)) notFound();
  const { supabase } = await requireUser();
  const data = await getEpisode(supabase, episodeId);
  if (!data) notFound();
  const { episode, stages } = data;
  const project = await getProject(supabase, episode.project_id);

  const completed = stages.filter((s) => s.status === "completed").length;
  const awaiting = stages.filter((s) => s.status === "awaiting_approval").length;
  const failed = stages.filter((s) => s.status === "failed").length;
  const current = stages.find((s) => s.status !== "completed" && s.status !== "cancelled");

  return (
    <>
      <PageHeader
        back={{ href: `/projects/${episode.project_id}`, label: project?.title ?? "Project" }}
        eyebrow={`Episode ${episode.number}${project ? ` · ${project.title}` : ""}`}
        title={episode.title}
        description={episode.synopsis ?? undefined}
        actions={<StatusBadge kind="episode" status={episode.status} />}
      />

      <Panel className="mb-6">
        <div className="grid grid-cols-2 gap-y-6 lg:grid-cols-4 lg:divide-x lg:divide-line">
          <div className="col-span-2 flex flex-col gap-2 px-5 py-5 lg:col-span-1">
            <Stat label="Pipeline progress" value={`${completed}/${stages.length}`} />
            <ProgressBar value={stageProgress(completed, stages.length)} label="Pipeline progress" />
          </div>
          <Stat
            className="px-5 py-5"
            label="Current stage"
            value={current ? STAGE_BY_KEY[current.stage].label : "Done"}
          />
          <Stat className="px-5 py-5" label="Awaiting your approval" value={awaiting} />
          <Stat className="px-5 py-5" label="Target length" value={`${episode.target_duration_s}s`} detail={failed > 0 ? `${failed} failed stages` : undefined} />
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {PHASES.map((phase) => (
            <PhasePanel key={phase} phase={phase} stages={stages.filter((s) => STAGE_BY_KEY[s.stage].phase === phase)} />
          ))}
        </div>
        <aside className="flex flex-col gap-6">
          <Panel>
            <PanelHeader eyebrow="How it runs" title="Approvals and spending" />
            <PanelBody className="flex flex-col gap-4 text-xs leading-relaxed text-fg-muted">
              <p className="flex gap-2.5">
                <Hand aria-hidden className="mt-0.5 size-4 shrink-0 text-viz-awaiting" />
                <span>
                  <strong className="font-medium text-fg">Approval gates</strong> pause the episode until you review
                  the output: script, characters, storyboard and keyframes.
                </span>
              </p>
              <p className="flex gap-2.5">
                <Coins aria-hidden className="mt-0.5 size-4 shrink-0 text-ember-400" />
                <span>
                  <strong className="font-medium text-fg">Paid stages</strong> call external providers. Each shows a
                  cost estimate and waits for your approval before any credits are spent.
                </span>
              </p>
              <p className="flex gap-2.5 rounded-md border border-line bg-white/[0.02] p-3">
                <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
                <span>
                  Stages are tracked from the moment an episode exists. Running them starts in Milestone 2 with the
                  story engine; each stage shows the milestone that enables it. Nothing on this page spends credits.
                </span>
              </p>
            </PanelBody>
          </Panel>
          <Panel>
            <PanelHeader eyebrow="Record" title="Details" />
            <PanelBody>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-fg-faint">Created</dt>
                  <dd className="mt-0.5 text-fg-muted">
                    <RelativeTime date={episode.created_at} />
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Updated</dt>
                  <dd className="mt-0.5 text-fg-muted">
                    <RelativeTime date={episode.updated_at} />
                  </dd>
                </div>
              </dl>
            </PanelBody>
          </Panel>
        </aside>
      </div>
    </>
  );
}

function PhasePanel({ phase, stages }: { phase: StagePhase; stages: StageRow[] }) {
  const first = stages[0]?.position;
  const last = stages[stages.length - 1]?.position;
  return (
    <Panel>
      <PanelHeader
        eyebrow={first !== undefined ? `Stages ${first}–${last}` : undefined}
        title={PHASE_LABELS[phase]}
        action={
          <span className="tabular text-xs text-fg-subtle">
            {stages.filter((s) => s.status === "completed").length}/{stages.length} done
          </span>
        }
      />
      <PanelBody>
        <ol className="relative">
          {stages.map((stage, i) => {
            const def = STAGE_BY_KEY[stage.stage];
            return (
              <li key={stage.id} className="relative flex gap-4 pb-5 last:pb-0">
                {i < stages.length - 1 ? (
                  <span aria-hidden className="absolute top-4 bottom-0 left-[5px] w-px bg-line-strong" />
                ) : null}
                <span aria-hidden className={cn("relative mt-1.5 size-[11px] shrink-0 rounded-full", DOT[stage.status])} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-fg-faint">{String(stage.position).padStart(2, "0")}</span>
                      <h3 className="text-sm text-fg">{def.label}</h3>
                      {def.approvalGate ? (
                        <Badge tone="warning" title="Pauses for your approval">
                          <Hand aria-hidden className="size-3" />
                          Gate
                        </Badge>
                      ) : null}
                      {def.paid ? (
                        <Badge tone="ember" title="Calls paid providers after a cost approval">
                          <Coins aria-hidden className="size-3" />
                          Paid
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-fg-subtle">{def.description}</p>
                    {stage.error ? <p className="mt-1.5 font-mono text-[11px] break-words text-danger">{stage.error}</p> : null}
                    {stage.attempts > 0 || stage.started_at ? (
                      <p className="mt-1 text-[11px] text-fg-faint">
                        {stage.attempts > 0 ? `${stage.attempts} attempt${stage.attempts === 1 ? "" : "s"}` : null}
                        {stage.started_at ? (
                          <>
                            {stage.attempts > 0 ? " · " : null}started <RelativeTime date={stage.started_at} />
                          </>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                    <StatusBadge kind="stage" status={stage.status} />
                    {stage.status === "pending" ? (
                      <span className="font-mono text-[10px] text-fg-faint" title={`Runnable from Milestone ${def.milestone}`}>
                        M{def.milestone}
                      </span>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </PanelBody>
    </Panel>
  );
}

function EpisodeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading episode">
      <PageHeaderSkeleton withBack />
      <Skeleton className="mb-6 h-28" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-[36rem] lg:col-span-2" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
