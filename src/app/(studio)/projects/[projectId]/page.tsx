import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Archive, ArchiveRestore, ArrowUpRight, Pencil, Upload } from "lucide-react";
import { AssetThumb } from "@/components/common/asset-thumb";
import { RelativeTime } from "@/components/common/relative-time";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/page-header";
import { EpisodeForm } from "@/components/projects/episode-form";
import { ActionButton } from "@/components/ui/action-button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ProgressBar, Skeleton } from "@/components/ui/feedback";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { requireUser } from "@/server/auth";
import { listAssets } from "@/server/services/assets";
import { listEpisodes } from "@/server/services/episodes";
import { getProject } from "@/server/services/projects";
import { getUsageSummary } from "@/server/services/usage";
import { STAGE_BY_KEY, genreLabel, stageProgress } from "@/shared/domain";
import { formatCount, formatQuantity, formatUsd } from "@/shared/format";
import { isUuid } from "@/shared/ids";
import { createEpisodeAction, setProjectStatusAction } from "../actions";

export const metadata: Metadata = { title: "Project" };

export default function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  return (
    <Suspense fallback={<ProjectSkeleton />}>
      <ProjectView params={params} />
    </Suspense>
  );
}

async function ProjectView({ params }: Pick<PageProps<"/projects/[projectId]">, "params">) {
  const { projectId } = await params;
  if (!isUuid(projectId)) notFound();
  const { supabase } = await requireUser();
  const project = await getProject(supabase, projectId);
  if (!project) notFound();

  const [episodes, assets, usage] = await Promise.all([
    listEpisodes(supabase, project.id),
    listAssets(supabase, { projectId: project.id, limit: 8 }),
    getUsageSummary(supabase, { days: 30, projectId: project.id }),
  ]);
  const archived = project.status === "archived";

  return (
    <>
      <PageHeader
        back={{ href: archived ? "/projects?status=archived" : "/projects", label: "Projects" }}
        eyebrow={
          <>
            {genreLabel(project.genre)} · {project.target_duration_s}s vertical
            {archived ? " · Archived" : ""}
          </>
        }
        title={project.title}
        description={project.logline ?? project.concept}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href={`/projects/${project.id}/edit`}>
                <Pencil aria-hidden />
                Edit
              </Link>
            </Button>
            {archived ? (
              <ActionButton action={setProjectStatusAction.bind(null, project.id, "active")} size="md" pendingLabel="Restoring…">
                <ArchiveRestore aria-hidden />
                Restore
              </ActionButton>
            ) : (
              <ActionButton
                action={setProjectStatusAction.bind(null, project.id, "archived")}
                size="md"
                variant="ghost"
                pendingLabel="Archiving…"
                confirm={{ prompt: "Archive this project?", label: "Archive" }}
              >
                <Archive aria-hidden />
                Archive
              </ActionButton>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Panel>
            <PanelHeader eyebrow="Episodes" title={`${formatCount(episodes.length)} in this project`} />
            <PanelBody>
              {episodes.length === 0 ? (
                <EmptyState
                  title="No episodes yet"
                  description="Create the first episode. Its 17 pipeline stages are set up immediately, ready for the story engine in Milestone 2."
                />
              ) : (
                <ul className="divide-y divide-line">
                  {episodes.map((e) => {
                    const done = e.progress?.completed_stages ?? 0;
                    const total = e.progress?.total_stages ?? 0;
                    const next = e.progress?.next_stage ? STAGE_BY_KEY[e.progress.next_stage] : null;
                    return (
                      <li key={e.id}>
                        <Link href={`/episodes/${e.id}`} className="group flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:gap-5">
                          <span className="font-mono text-xs text-fg-faint">{String(e.number).padStart(2, "0")}</span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-fg group-hover:text-ember-300">{e.title}</p>
                            <p className="truncate text-xs text-fg-subtle">
                              {e.target_duration_s}s · {next ? `Next: ${next.label}` : "All stages done"}
                            </p>
                          </div>
                          <div className="flex w-full items-center gap-3 sm:w-48">
                            <ProgressBar
                              value={stageProgress(done, total)}
                              tone={e.status === "failed" ? "danger" : e.status === "completed" ? "success" : "ember"}
                              label={`${e.title} progress`}
                            />
                            <span className="tabular shrink-0 text-xs text-fg-subtle">
                              {done}/{total}
                            </span>
                          </div>
                          <StatusBadge kind="episode" status={e.status} className="self-start sm:self-center" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader
              eyebrow="Assets"
              title="Project library"
              action={
                <div className="flex items-center gap-3">
                  <Link href={`/assets?project=${project.id}`} className="inline-flex items-center gap-1 text-xs text-fg-subtle hover:text-fg">
                    All <ArrowUpRight aria-hidden className="size-3" />
                  </Link>
                  <Button asChild size="sm">
                    <Link href={`/assets?project=${project.id}#upload`}>
                      <Upload aria-hidden />
                      Upload
                    </Link>
                  </Button>
                </div>
              }
            />
            <PanelBody>
              {assets.length === 0 ? (
                <EmptyState
                  title="No assets in this project"
                  description="Upload character references, locations, music or voice samples, or move existing assets here from the library."
                />
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {assets.map((a) => (
                    <li key={a.id}>
                      <Link href={`/assets/${a.id}`} className="group block">
                        <AssetThumb
                          kind={a.kind}
                          url={a.url}
                          durationMs={a.duration_ms}
                          className="aspect-square rounded-md ring-1 ring-line transition group-hover:ring-ember-500/40"
                        />
                        <p className="mt-1.5 truncate text-xs text-fg-muted group-hover:text-fg">{a.title}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </PanelBody>
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          {archived ? null : (
            <Panel>
              <PanelHeader eyebrow="New" title="Add an episode" />
              <PanelBody>
                <EpisodeForm action={createEpisodeAction} projectId={project.id} defaultDuration={project.target_duration_s} />
              </PanelBody>
            </Panel>
          )}

          <Panel>
            <PanelHeader eyebrow="Brief" title="Concept" />
            <PanelBody className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed whitespace-pre-line text-fg-muted">{project.concept}</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-xs">
                <div>
                  <dt className="text-fg-faint">Genre</dt>
                  <dd className="mt-0.5 text-fg-muted">{genreLabel(project.genre)}</dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Target length</dt>
                  <dd className="mt-0.5 text-fg-muted">{project.target_duration_s} seconds</dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Tone</dt>
                  <dd className="mt-0.5 text-fg-muted">{project.tone ?? "Not set"}</dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Budget</dt>
                  <dd className="mt-0.5 text-fg-muted">
                    {project.budget_usd_micros === null ? "No cap" : formatUsd(project.budget_usd_micros)}
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Created</dt>
                  <dd className="mt-0.5 text-fg-muted">
                    <RelativeTime date={project.created_at} />
                  </dd>
                </div>
                <div>
                  <dt className="text-fg-faint">Updated</dt>
                  <dd className="mt-0.5 text-fg-muted">
                    <RelativeTime date={project.updated_at} />
                  </dd>
                </div>
              </dl>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader eyebrow="Last 30 days" title="Spend on this project" />
            <PanelBody className="flex flex-col gap-3 text-xs">
              <div className="flex items-baseline justify-between">
                <span className="text-fg-subtle">Known spend</span>
                <span className="text-lg font-semibold text-fg">{formatUsd(usage.knownCostUsdMicros)}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-fg-subtle">Provider calls</span>
                <span className="tabular text-fg-muted">{formatCount(usage.requests)}</span>
              </div>
              {usage.unknownCostRequests > 0 ? (
                <Badge tone="warning" className="self-start">
                  {formatQuantity(usage.unknownCostRequests, "call")} with unknown cost
                </Badge>
              ) : null}
              {project.budget_usd_micros !== null && project.budget_usd_micros > 0 ? (
                <div className="flex flex-col gap-1.5 pt-1">
                  <ProgressBar
                    value={usage.knownCostUsdMicros / project.budget_usd_micros}
                    tone={usage.knownCostUsdMicros > project.budget_usd_micros ? "danger" : "ember"}
                    label="Known spend against budget"
                  />
                  <span className="text-fg-subtle">
                    {formatUsd(usage.knownCostUsdMicros)} of {formatUsd(project.budget_usd_micros)} budget (30-day window)
                  </span>
                </div>
              ) : null}
            </PanelBody>
          </Panel>
        </div>
      </div>
    </>
  );
}

function ProjectSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading project">
      <PageHeaderSkeleton withBack />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-96 lg:col-span-2" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
