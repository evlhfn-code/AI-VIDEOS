/* eslint-disable @next/next/no-img-element -- signed Storage URLs expire hourly; the image optimizer would cache dead URLs. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExternalLink, FileText, RotateCcw, Trash2 } from "lucide-react";
import { AssetEditForm } from "@/components/assets/asset-edit-form";
import { AutoRefresh } from "@/components/common/auto-refresh";
import { RelativeTime } from "@/components/common/relative-time";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/feedback";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { idempotencyKeys } from "@/pipeline/jobs";
import { requireUser } from "@/server/auth";
import { type AssetWithUrl, getAsset } from "@/server/services/assets";
import { type JobRow, getJobByKey } from "@/server/services/jobs";
import { listProjects } from "@/server/services/projects";
import { ASSET_ROLE_LABELS } from "@/shared/domain";
import { formatBytes, formatTimecode } from "@/shared/format";
import { isUuid } from "@/shared/ids";
import { summarizeMedia } from "@/shared/media";
import { isProbeable } from "@/shared/storage";
import { deleteAssetAction, reanalyseAssetAction } from "../actions";

export const metadata: Metadata = { title: "Asset" };

export default function AssetPage({ params }: PageProps<"/assets/[assetId]">) {
  return (
    <Suspense fallback={<AssetSkeleton />}>
      <AssetView params={params} />
    </Suspense>
  );
}

async function AssetView({ params }: Pick<PageProps<"/assets/[assetId]">, "params">) {
  const { assetId } = await params;
  if (!isUuid(assetId)) notFound();
  const { supabase } = await requireUser();
  const asset = await getAsset(supabase, assetId);
  if (!asset) notFound();
  const [projects, job] = await Promise.all([
    listProjects(supabase),
    isProbeable(asset.kind) ? getJobByKey(supabase, idempotencyKeys.assetProbe(asset.id)) : Promise.resolve(null),
  ]);
  const project = projects.find((p) => p.id === asset.project_id) ?? null;
  const media = summarizeMedia(asset.metadata);
  const analysing = asset.status === "pending" && (job?.status === "queued" || job?.status === "processing");

  return (
    <>
      <AutoRefresh active={analysing} />
      <PageHeader
        back={{ href: project ? `/assets?project=${project.id}` : "/assets", label: project ? `${project.title} assets` : "Asset library" }}
        eyebrow={`${asset.kind} · ${ASSET_ROLE_LABELS[asset.role]}`}
        title={asset.title}
        actions={<StatusBadge kind="asset" status={asset.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel className="overflow-hidden">
            <Preview asset={asset} />
          </Panel>
          <Panel>
            <PanelHeader eyebrow="File" title="Technical details" />
            <PanelBody>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-xs sm:grid-cols-3">
                <Detail label="Type" value={asset.mime_type} />
                <Detail label="Size" value={formatBytes(asset.size_bytes)} />
                <Detail label="Dimensions" value={asset.width && asset.height ? `${asset.width} × ${asset.height}` : pendingOr(asset, "—")} />
                <Detail label="Duration" value={asset.duration_ms ? formatTimecode(asset.duration_ms) : pendingOr(asset, "—")} />
                <Detail label="Source" value={asset.source === "upload" ? "Uploaded" : asset.source === "render" ? "Render" : "Generated"} />
                <Detail label="Uploaded" value={<RelativeTime date={asset.created_at} />} />
                {media?.video ? <Detail label="Video" value={media.video} /> : null}
                {media?.audio ? <Detail label="Audio" value={media.audio} /> : null}
                {/* Checksums come from media analysis, which documents don't go through. */}
                {isProbeable(asset.kind) || asset.checksum_sha256 ? (
                  <div className="col-span-2 sm:col-span-3">
                    <dt className="text-fg-faint">SHA-256</dt>
                    <dd className="mt-0.5 font-mono text-[11px] break-all text-fg-muted">
                      {asset.checksum_sha256 ?? pendingOr(asset, "Not computed")}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </PanelBody>
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <Panel>
            <PanelHeader eyebrow="Organise" title="Details" />
            <PanelBody className="flex flex-col gap-4">
              <AssetEditForm
                assetId={asset.id}
                defaults={{ title: asset.title, tags: asset.tags.join(", "), projectId: asset.project_id ?? "" }}
                projects={projects.filter((p) => p.status === "active" || p.id === asset.project_id).map((p) => ({ id: p.id, title: p.title }))}
              />
              {asset.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 border-t border-line pt-4">
                  {asset.tags.map((tag) => (
                    <Link key={tag} href={`/assets?tag=${encodeURIComponent(tag)}`}>
                      <Badge tone="neutral" className="hover:border-ember-500/40">
                        #{tag}
                      </Badge>
                    </Link>
                  ))}
                </div>
              ) : null}
            </PanelBody>
          </Panel>

          {isProbeable(asset.kind) ? <AnalysisPanel asset={asset} job={job} /> : null}

          <Panel>
            <PanelHeader eyebrow="Danger zone" title="Delete" />
            <PanelBody className="flex flex-col gap-3 text-xs text-fg-subtle">
              {asset.status === "approved" ? (
                <p>Approved assets can&apos;t be deleted: storyboards and renders may depend on them.</p>
              ) : (
                <>
                  <p>Deletes the file from storage and removes it from every list. This can&apos;t be undone.</p>
                  <ActionButton
                    action={deleteAssetAction.bind(null, asset.id)}
                    variant="danger"
                    pendingLabel="Deleting…"
                    confirm={{ prompt: "Delete permanently?", label: "Delete" }}
                  >
                    <Trash2 aria-hidden />
                    Delete asset
                  </ActionButton>
                </>
              )}
            </PanelBody>
          </Panel>
        </div>
      </div>
    </>
  );
}

function pendingOr(asset: AssetWithUrl, fallback: string): string {
  return asset.status === "pending" ? "Analysing…" : fallback;
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-fg-faint">{label}</dt>
      <dd className="mt-0.5 truncate text-fg-muted">{value}</dd>
    </div>
  );
}

function Preview({ asset }: { asset: AssetWithUrl }) {
  if (!asset.url) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 bg-ink-850 px-6 py-16 text-center">
        <FileText aria-hidden className="size-8 text-fg-faint" />
        <p className="text-sm text-fg-muted">No inline preview for this file type.</p>
        <p className="text-xs text-fg-subtle">{asset.mime_type}</p>
      </div>
    );
  }
  if (asset.kind === "image") {
    return (
      <div className="grid max-h-[70vh] place-items-center bg-[repeating-conic-gradient(var(--color-ink-850)_0%_25%,var(--color-ink-800)_0%_50%)] bg-[length:24px_24px]">
        <img src={asset.url} alt={asset.title} className="max-h-[70vh] w-auto object-contain" />
      </div>
    );
  }
  if (asset.kind === "video") {
    return (
      <div className="grid place-items-center bg-black">
        <video src={asset.url} controls playsInline preload="metadata" className="max-h-[70vh] w-auto" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 bg-ink-850 px-6 py-10">
      <audio src={asset.url} controls preload="metadata" className="w-full" />
      <Button asChild variant="ghost" size="sm" className="self-start">
        <a href={asset.url} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden />
          Open file
        </a>
      </Button>
    </div>
  );
}

function AnalysisPanel({ asset, job }: { asset: AssetWithUrl; job: JobRow | null }) {
  const canRetry =
    (asset.status === "failed" || asset.status === "pending") &&
    (!job || job.status === "failed" || job.status === "cancelled");
  return (
    <Panel>
      <PanelHeader eyebrow="Media analysis" title="Probe" />
      <PanelBody className="flex flex-col gap-3 text-xs text-fg-muted">
        {asset.status === "pending" && job && (job.status === "queued" || job.status === "processing") ? (
          <p>
            {job.status === "queued" ? "Queued." : "Running now."} The worker reads dimensions, duration and a checksum.
            {job.status === "queued" ? " If this stays queued, make sure the worker is running (pnpm worker)." : ""}
          </p>
        ) : asset.status === "pending" && !job ? (
          <p>Analysis was never queued for this file.</p>
        ) : asset.status === "failed" || job?.status === "failed" ? (
          <p className="text-danger">{job?.last_error ?? "Analysis failed."}</p>
        ) : (
          <p>Analysed{job?.completed_at ? <> <RelativeTime date={job.completed_at} /></> : ""}.</p>
        )}
        {job ? (
          <Link href="/jobs" className="self-start text-fg-subtle hover:text-fg">
            Job: {job.status} · attempt {job.attempts}/{job.max_attempts}
          </Link>
        ) : null}
        {canRetry ? (
          <ActionButton action={reanalyseAssetAction.bind(null, asset.id)} pendingLabel="Queueing…" showSuccess>
            <RotateCcw aria-hidden />
            Analyse again
          </ActionButton>
        ) : null}
      </PanelBody>
    </Panel>
  );
}

function AssetSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading asset">
      <PageHeaderSkeleton withBack />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Skeleton className="h-[28rem]" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
