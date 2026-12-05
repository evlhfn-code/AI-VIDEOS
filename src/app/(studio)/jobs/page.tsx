import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Ban, ListChecks, RotateCcw } from "lucide-react";
import { StatusDistribution } from "@/components/charts/status-distribution";
import { RelativeTime } from "@/components/common/relative-time";
import { AutoRefresh } from "@/components/common/auto-refresh";
import { PageHeader } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, ProgressBar, Skeleton } from "@/components/ui/feedback";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { JOB_DEFINITIONS, jobLabel, jobSubject } from "@/pipeline/jobs";
import { requireUser } from "@/server/auth";
import { foldStatusCounts } from "@/server/services/dashboard";
import { type JobRow, listJobs } from "@/server/services/jobs";
import { cancelJobAction, retryJobAction } from "./actions";

export const metadata: Metadata = { title: "Jobs" };

const FILTERS = {
  all: { label: "All", statuses: [] },
  active: { label: "Active", statuses: ["queued", "processing"] },
  failed: { label: "Failed", statuses: ["failed"] },
  completed: { label: "Completed", statuses: ["completed"] },
  cancelled: { label: "Cancelled", statuses: ["cancelled"] },
} as const satisfies Record<string, { label: string; statuses: readonly JobRow["status"][] }>;
type FilterKey = keyof typeof FILTERS;

export default function JobsPage({ searchParams }: PageProps<"/jobs">) {
  return (
    <>
      <PageHeader
        eyebrow="Background work"
        title="Jobs"
        description="Everything the worker runs: media analysis today, generation and rendering in later milestones. Failed jobs retry automatically with backoff before they stop."
      />
      <Suspense fallback={<JobsSkeleton />}>
        <JobsView searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function JobsView({ searchParams }: Pick<PageProps<"/jobs">, "searchParams">) {
  const { status } = await searchParams;
  const filter: FilterKey = typeof status === "string" && status in FILTERS ? (status as FilterKey) : "all";
  const { supabase } = await requireUser();
  const [jobs, counts] = await Promise.all([
    listJobs(supabase, { statuses: [...FILTERS[filter].statuses], limit: 100 }),
    supabase.from("status_counts").select("*").eq("entity", "job"),
  ]);
  if (counts.error) throw new Error(`Could not load job counts: ${counts.error.message}`);
  const byStatus = foldStatusCounts(counts.data).jobs;

  // Name each job's subject. A missing title means the asset was deleted since.
  const assetIds = [...new Set(jobs.flatMap((job) => jobSubject(job.type, job.payload)?.id ?? []))];
  const assetTitles = new Map<string, string>();
  if (assetIds.length > 0) {
    const { data, error } = await supabase.from("assets").select("id, title").in("id", assetIds);
    if (error) throw new Error(`Could not load job subjects: ${error.message}`);
    for (const asset of data) assetTitles.set(asset.id, asset.title);
  }
  const live = byStatus.queued + byStatus.processing > 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <AutoRefresh active={live} />
      <div className="flex min-w-0 flex-col gap-5">
        <nav aria-label="Job status" className="flex gap-1 overflow-x-auto border-b border-line">
          {(Object.keys(FILTERS) as FilterKey[]).map((key) => (
            <Link
              key={key}
              href={key === "all" ? "/jobs" : `/jobs?status=${key}`}
              aria-current={key === filter ? "page" : undefined}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-3 pb-2.5 text-sm transition-colors",
                key === filter ? "border-ember-500 text-fg" : "border-transparent text-fg-subtle hover:text-fg-muted",
              )}
            >
              {FILTERS[key].label}
            </Link>
          ))}
        </nav>

        {jobs.length === 0 ? (
          <EmptyState
            icon={<ListChecks />}
            title={filter === "all" ? "No jobs yet" : `No ${FILTERS[filter].label.toLowerCase()} jobs`}
            description={filter === "all" ? "Uploading an image, video or audio file queues its media analysis here." : undefined}
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {jobs.map((job) => (
              <JobRowItem key={job.id} job={job} assetTitles={assetTitles} />
            ))}
          </ul>
        )}
      </div>

      <Panel className="h-fit">
        <PanelHeader eyebrow="All jobs" title="By status" />
        <PanelBody>
          <StatusDistribution title="Jobs" counts={byStatus} emptyLabel="Nothing has run yet." />
          {live ? <p className="mt-4 text-[11px] text-fg-faint">Refreshing every few seconds while jobs are active.</p> : null}
        </PanelBody>
      </Panel>
    </div>
  );
}

function JobRowItem({ job, assetTitles }: { job: JobRow; assetTitles: Map<string, string> }) {
  const known = job.type in JOB_DEFINITIONS;
  const subject = jobSubject(job.type, job.payload);
  const subjectTitle = subject ? assetTitles.get(subject.id) : undefined;
  // A queued job with attempts behind it failed before and is waiting out its backoff.
  const waitingToRetry = job.status === "queued" && job.attempts > 0;
  return (
    <li className="rounded-lg border border-line bg-ink-900/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-fg">
            {jobLabel(job.type)}
            {subject ? (
              <>
                <span className="text-fg-faint"> · </span>
                {subjectTitle !== undefined ? (
                  <Link href={`/assets/${subject.id}`} className="text-fg-muted hover:text-ember-300 hover:underline">
                    {subjectTitle}
                  </Link>
                ) : (
                  <span className="text-fg-faint">deleted asset</span>
                )}
              </>
            ) : null}
          </p>
          <p className="truncate font-mono text-[11px] text-fg-faint">
            {job.type}
            {!known ? " · unknown type" : ""}
          </p>
        </div>
        <span className="text-xs text-fg-subtle">
          Attempt {job.attempts}/{job.max_attempts}
        </span>
        <RelativeTime date={job.updated_at} className="text-xs text-fg-subtle" />
        <StatusBadge kind="job" status={job.status} />
      </div>

      {job.status === "processing" ? (
        <div className="mt-3 flex items-center gap-3">
          <ProgressBar value={job.progress / 100} tone="arc" label={`${jobLabel(job.type)} progress`} />
          <span className="tabular shrink-0 text-xs text-fg-subtle">{job.progress}%</span>
        </div>
      ) : null}
      {job.progress_message && job.status === "processing" ? <p className="mt-1.5 text-xs text-fg-muted">{job.progress_message}</p> : null}
      {waitingToRetry ? (
        <p className="mt-1.5 text-xs text-fg-subtle">
          Previous attempt failed. Next attempt scheduled <RelativeTime date={job.run_at} />.
        </p>
      ) : null}
      {job.last_error && job.status !== "completed" ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-danger/90 select-none">Last error</summary>
          <pre className="mt-1.5 max-h-40 overflow-auto rounded-md bg-ink-950 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-danger/80">
            {job.last_error}
          </pre>
        </details>
      ) : null}

      {job.status === "queued" || job.status === "processing" || job.status === "failed" || job.status === "cancelled" ? (
        <div className="mt-3 flex gap-2 border-t border-line pt-3">
          {job.status === "queued" || job.status === "processing" ? (
            <ActionButton action={cancelJobAction.bind(null, job.id)} variant="ghost" pendingLabel="Cancelling…">
              <Ban aria-hidden />
              Cancel
            </ActionButton>
          ) : (
            <ActionButton action={retryJobAction.bind(null, job.id)} pendingLabel="Queueing…">
              <RotateCcw aria-hidden />
              Retry
            </ActionButton>
          )}
        </div>
      ) : null}
    </li>
  );
}

function JobsSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]" aria-busy="true" aria-label="Loading jobs">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-80" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
