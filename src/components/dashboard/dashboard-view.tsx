import Link from "next/link";
import { ArrowUpRight, CircleCheck, FolderOpen, Images, KeyRound, Lock, TriangleAlert } from "lucide-react";
import { DailyBars } from "@/components/charts/daily-bars";
import { StatusDistribution } from "@/components/charts/status-distribution";
import { AssetThumb } from "@/components/common/asset-thumb";
import { GenrePoster } from "@/components/common/genre-poster";
import { RelativeTime } from "@/components/common/relative-time";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ProgressBar, Stat } from "@/components/ui/feedback";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { jobLabel } from "@/pipeline/jobs";
import type { DashboardData, ProductionItem } from "@/server/services/dashboard";
import type { UsageSummary } from "@/server/services/usage";
import { STAGE_BY_KEY, genreLabel, stageProgress } from "@/shared/domain";
import { formatBytes, formatCount, formatQuantity, formatUsd } from "@/shared/format";
import { formatShare } from "@/components/charts/scale";

export function DashboardView({ data }: { data: DashboardData }) {
  const { stats } = data;
  return (
    <div className="flex flex-col gap-6">
      <Panel>
        <div className="grid grid-cols-2 divide-line max-lg:gap-y-6 lg:grid-cols-4 lg:divide-x">
          <Stat
            className="px-5 py-5"
            label="Active projects"
            value={formatCount(stats.activeProjects)}
            detail={`${formatCount(stats.projects)} in total`}
          />
          <Stat
            className="px-5 py-5"
            label="Episodes"
            value={formatCount(stats.episodes)}
            detail={`${formatCount(data.episodesByStatus.in_production)} in production · ${formatCount(data.episodesByStatus.completed)} completed`}
          />
          <Stat
            className="px-5 py-5"
            label="Assets"
            value={formatCount(stats.assets)}
            detail={`${formatBytes(stats.storageBytes)} stored`}
          />
          <Stat
            className="px-5 py-5"
            label="Known spend, last 30 days"
            value={formatUsd(data.usage.knownCostUsdMicros)}
            detail={
              data.usage.unknownCostRequests > 0
                ? `Plus ${formatQuantity(data.usage.unknownCostRequests, "call")} with unknown cost`
                : data.usage.requests > 0
                  ? formatQuantity(data.usage.requests, "provider call")
                  : "No provider calls yet"
            }
          />
        </div>
      </Panel>

      {stats.projects === 0 ? <WelcomePanel /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <ProductionsPanel items={data.activeProductions} className="lg:col-span-2" />
        <Panel>
          <PanelHeader eyebrow="Pipeline" title="Status across the studio" />
          <PanelBody className="flex flex-col gap-7">
            <StatusDistribution
              title="Pipeline stages"
              counts={data.stagesByStatus}
              emptyLabel="Stages appear when you create an episode."
            />
            <StatusDistribution
              title="Jobs"
              counts={data.jobsByStatus}
              emptyLabel="No background jobs yet. Uploads queue media analysis."
            />
          </PanelBody>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <UsagePanel usage={data.usage} className="lg:col-span-2" />
        <RecentProjectsPanel data={data} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <RecentAssetsPanel data={data} className="lg:col-span-2" />
        <AttentionPanel data={data} />
      </div>

      {data.completedEpisodes.length > 0 ? (
        <Panel>
          <PanelHeader eyebrow="Delivered" title="Recently completed" />
          <PanelBody>
            <ul className="divide-y divide-line">
              {data.completedEpisodes.map((item) => (
                <ProductionRow key={item.episode.id} item={item} />
              ))}
            </ul>
          </PanelBody>
        </Panel>
      ) : null}
    </div>
  );
}

function WelcomePanel() {
  const steps = [
    { icon: FolderOpen, title: "Create a project", body: "A title, a one-line concept, a genre and a target length.", href: "/projects/new", cta: "New project" },
    { icon: Images, title: "Upload references", body: "Character art, locations, music or voice samples for the project.", href: "/assets", cta: "Open library" },
    { icon: KeyRound, title: "Check providers", body: "See which AI providers are configured and what each one needs.", href: "/settings#providers", cta: "Settings" },
  ];
  return (
    <Panel className="overflow-hidden">
      <div className="relative px-6 pt-6 pb-2">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_200px_at_0%_0%,rgb(245_138_69/0.12),transparent_70%)]" />
        <p className="type-eyebrow relative">Getting started</p>
        <h2 className="type-display relative mt-2 text-3xl text-fg">Your studio is ready</h2>
        <p className="relative mt-2 max-w-xl text-sm text-fg-muted">
          Set up a project and its reference material now. Story generation and the production pipeline
          arrive in Milestone 2, and nothing spends provider credits without your approval.
        </p>
      </div>
      <ol className="grid gap-px bg-line sm:grid-cols-3">
        {steps.map(({ icon: Icon, title, body, href, cta }, i) => (
          <li key={title} className="flex flex-col gap-3 bg-ink-900 p-6">
            <div className="flex items-center gap-2 text-fg-subtle">
              <span className="font-mono text-[11px]">0{i + 1}</span>
              <Icon aria-hidden className="size-4 text-ember-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-fg">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-fg-subtle">{body}</p>
            </div>
            <Button asChild size="sm" variant={i === 0 ? "primary" : "secondary"} className="mt-auto self-start">
              <Link href={href}>{cta}</Link>
            </Button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function ProductionRow({ item }: { item: ProductionItem }) {
  const { episode, progress, projectTitle } = item;
  const completed = progress?.completed_stages ?? 0;
  const total = progress?.total_stages ?? 0;
  const next = progress?.next_stage ? STAGE_BY_KEY[progress.next_stage] : null;
  const tone = episode.status === "failed" ? "danger" : episode.status === "completed" ? "success" : "ember";
  return (
    <li>
      <Link href={`/episodes/${episode.id}`} className="group flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:gap-5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-fg-subtle">
            {projectTitle} · Episode {episode.number}
          </p>
          <p className="truncate text-sm text-fg group-hover:text-ember-300">{episode.title}</p>
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-56">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate text-fg-subtle">{next ? `Next: ${next.label}` : "All stages done"}</span>
            <span className="tabular text-fg-muted">
              {completed}/{total}
            </span>
          </div>
          <ProgressBar value={stageProgress(completed, total)} tone={tone} label={`${episode.title} progress`} />
        </div>
        <StatusBadge kind="episode" status={episode.status} className="self-start sm:self-center" />
      </Link>
    </li>
  );
}

function ProductionsPanel({ items, className }: { items: ProductionItem[]; className?: string }) {
  return (
    <Panel className={className}>
      <PanelHeader eyebrow="In production" title="Active productions" />
      <PanelBody>
        {items.length === 0 ? (
          <EmptyState
            icon={<Lock />}
            title="Nothing in production"
            description="Episodes enter production when the pipeline runs, which arrives in Milestone 2. Drafts are listed on each project."
            action={
              <Button asChild size="sm">
                <Link href="/projects">View projects</Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <ProductionRow key={item.episode.id} item={item} />
            ))}
          </ul>
        )}
      </PanelBody>
    </Panel>
  );
}

function UsagePanel({ usage, className }: { usage: UsageSummary; className?: string }) {
  const hasCost = usage.knownCostUsdMicros > 0;
  return (
    <Panel className={className}>
      <PanelHeader
        eyebrow={`Last ${usage.days} days`}
        title="Spend and provider usage"
        action={
          <Link href="/settings#pricing" className="text-xs text-fg-subtle hover:text-fg">
            Pricing
          </Link>
        }
      />
      <PanelBody className="flex flex-col gap-6">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <UsageFigure label="Known spend" value={formatUsd(usage.knownCostUsdMicros)} />
          <UsageFigure label="Provider calls" value={formatCount(usage.requests)} />
          <UsageFigure label="Calls, cost unknown" value={formatCount(usage.unknownCostRequests)} />
          <UsageFigure label="Estimated share" value={hasCost ? formatShare(usage.estimatedShare) : "—"} />
        </dl>

        {usage.requests === 0 ? (
          <EmptyState
            title="No provider calls recorded"
            description="Every provider call is logged here with its cost: reported by the provider, estimated from the price table, or marked unknown. Mock calls are recorded at $0."
          />
        ) : hasCost ? (
          <DailyBars
            label="Known spend per day"
            data={usage.daily.map((d) => ({ day: d.day, value: d.costUsdMicros, detail: formatQuantity(d.requests, "call") }))}
            formatValue={(v) => formatUsd(v)}
          />
        ) : (
          <DailyBars
            label="Provider calls per day (no priced calls yet)"
            data={usage.daily.map((d) => ({ day: d.day, value: d.requests }))}
            formatValue={formatCount}
          />
        )}

        {usage.byProvider.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-fg-subtle">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-3 font-normal">Provider</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Calls</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Known spend</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Cost unknown</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Failed</th>
                  <th scope="col" className="py-2 text-right font-normal">Mock</th>
                </tr>
              </thead>
              <tbody className="tabular text-fg-muted">
                {usage.byProvider.map((p) => (
                  <tr key={p.provider} className="border-b border-line last:border-0">
                    <th scope="row" className="py-2 pr-3 font-normal text-fg">{p.provider}</th>
                    <td className="py-2 pr-3 text-right">{formatCount(p.requests)}</td>
                    <td className="py-2 pr-3 text-right text-fg">{formatUsd(p.knownCostUsdMicros)}</td>
                    <td className="py-2 pr-3 text-right">{formatCount(p.unknownCostRequests)}</td>
                    <td className="py-2 pr-3 text-right">{formatCount(p.failedRequests)}</td>
                    <td className="py-2 text-right">{formatCount(p.mockRequests)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </PanelBody>
    </Panel>
  );
}

function UsageFigure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-fg">{value}</dd>
    </div>
  );
}

function RecentProjectsPanel({ data }: { data: DashboardData }) {
  return (
    <Panel>
      <PanelHeader
        eyebrow="Projects"
        title="Recently updated"
        action={
          <Link href="/projects" className="inline-flex items-center gap-1 text-xs text-fg-subtle hover:text-fg">
            All <ArrowUpRight aria-hidden className="size-3" />
          </Link>
        }
      />
      <PanelBody>
        {data.recentProjects.length === 0 ? (
          <EmptyState
            title="No projects yet"
            action={
              <Button asChild size="sm" variant="primary">
                <Link href="/projects/new">New project</Link>
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-1">
            {data.recentProjects.map((p) => (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="group -mx-2 flex items-center gap-3 rounded-md p-2 hover:bg-white/[0.03]">
                  <GenrePoster genre={p.genre} title={p.title} className="size-10 shrink-0 rounded-md [&_span]:text-2xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-fg group-hover:text-ember-300">{p.title}</p>
                    <p className="truncate text-xs text-fg-subtle">
                      {genreLabel(p.genre)} · {formatQuantity(p.episodeCount, "episode")}
                    </p>
                  </div>
                  <RelativeTime date={p.updated_at} className="shrink-0 text-xs text-fg-faint" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PanelBody>
    </Panel>
  );
}

function RecentAssetsPanel({ data, className }: { data: DashboardData; className?: string }) {
  return (
    <Panel className={className}>
      <PanelHeader
        eyebrow="Asset library"
        title="Latest uploads"
        action={
          <Link href="/assets" className="inline-flex items-center gap-1 text-xs text-fg-subtle hover:text-fg">
            Library <ArrowUpRight aria-hidden className="size-3" />
          </Link>
        }
      />
      <PanelBody>
        {data.recentAssets.length === 0 ? (
          <EmptyState
            icon={<Images />}
            title="No assets yet"
            description="Upload reference images, video, music or voice samples. Media files are analysed in the background."
            action={
              <Button asChild size="sm">
                <Link href="/assets">Upload assets</Link>
              </Button>
            }
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {data.recentAssets.map((a) => (
              <li key={a.id}>
                <Link href={`/assets/${a.id}`} className="group block">
                  <AssetThumb
                    kind={a.kind}
                    url={a.url}
                    durationMs={a.duration_ms}
                    className="aspect-[4/5] rounded-md ring-1 ring-line transition group-hover:ring-ember-500/40"
                  />
                  <p className="mt-1.5 truncate text-xs text-fg-muted group-hover:text-fg">{a.title}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PanelBody>
    </Panel>
  );
}

function AttentionPanel({ data }: { data: DashboardData }) {
  return (
    <Panel>
      <PanelHeader
        eyebrow="Needs attention"
        title="Failed jobs"
        action={
          data.failedJobs.length > 0 ? (
            <Link href="/jobs?status=failed" className="inline-flex items-center gap-1 text-xs text-fg-subtle hover:text-fg">
              Review <ArrowUpRight aria-hidden className="size-3" />
            </Link>
          ) : null
        }
      />
      <PanelBody>
        {data.failedJobs.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-md border border-line px-3 py-3 text-xs text-fg-muted">
            <CircleCheck aria-hidden className="size-4 text-success" />
            No failed jobs.
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.failedJobs.map((job) => (
              <li key={job.id} className="rounded-md border border-danger/20 bg-danger-bg/40 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-danger" />
                  <p className="flex-1 truncate text-xs font-medium text-fg">{jobLabel(job.type)}</p>
                  <RelativeTime date={job.updated_at} className="shrink-0 text-[11px] text-fg-faint" />
                </div>
                {job.last_error ? (
                  <p className="mt-1 line-clamp-2 font-mono text-[11px] break-words text-danger/80">{job.last_error}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </PanelBody>
    </Panel>
  );
}
