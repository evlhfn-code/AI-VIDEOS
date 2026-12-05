import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Images, Search } from "lucide-react";
import { AssetCard } from "@/components/assets/asset-card";
import { Uploader } from "@/components/assets/uploader";
import { AutoRefresh } from "@/components/common/auto-refresh";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { Input, Label, Select } from "@/components/ui/form";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { requireUser } from "@/server/auth";
import { type AssetFilter, listAssets } from "@/server/services/assets";
import { countActiveJobs } from "@/server/services/jobs";
import { listProjects } from "@/server/services/projects";
import { ASSET_KINDS, type AssetKind } from "@/shared/domain";
import { isUuid } from "@/shared/ids";

export const metadata: Metadata = { title: "Asset library" };

type SearchParams = PageProps<"/assets">["searchParams"];

export default function AssetsPage({ searchParams }: PageProps<"/assets">) {
  return (
    <>
      <PageHeader
        eyebrow="Library"
        title="Assets"
        description="Reference art, footage, music and voice samples. Files are stored privately; media is analysed in the background for dimensions, duration and a checksum."
      />
      <Suspense fallback={<LibrarySkeleton />}>
        <Library searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function Library({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = first(params.q)?.trim().slice(0, 100) || undefined;
  const tag = first(params.tag)?.trim().toLowerCase().slice(0, 40) || undefined;
  const kindParam = first(params.kind);
  const kind = ASSET_KINDS.some((k) => k.value === kindParam) ? (kindParam as AssetKind) : undefined;
  const projectParam = first(params.project);
  const projectId = projectParam === "unsorted" || isUuid(projectParam) ? projectParam : undefined;

  const { supabase } = await requireUser();
  const filter: AssetFilter = { kind, projectId, query, tag };
  const [projects, assets] = await Promise.all([listProjects(supabase, { status: "active" }), listAssets(supabase, filter)]);
  const filtered = Boolean(query || tag || kind || projectId);
  // Keep "Analysing" badges current while the worker can still finish them.
  const analysing = assets.some((a) => a.status === "pending") && (await countActiveJobs(supabase, "asset.probe")) > 0;
  const uploadProject = projectId && projectId !== "unsorted" && projects.some((p) => p.id === projectId) ? projectId : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <AutoRefresh active={analysing} />
      <div className="flex min-w-0 flex-col gap-5">
        <form method="get" action="/assets" role="search" className="grid gap-3 rounded-lg border border-line bg-ink-900/60 p-3 sm:grid-cols-[minmax(0,1fr)_9rem_11rem_auto] sm:items-end">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="q">Search titles</Label>
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-fg-subtle" />
              <Input id="q" name="q" type="search" defaultValue={query} placeholder="Search" className="pl-8" />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="kind">Type</Label>
            <Select id="kind" name="kind" defaultValue={kind ?? ""}>
              <option value="">All types</option>
              {ASSET_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project">Project</Label>
            <Select id="project" name="project" defaultValue={projectId ?? ""}>
              <option value="">All projects</option>
              <option value="unsorted">Unsorted</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2">
            {tag ? <input type="hidden" name="tag" value={tag} /> : null}
            <Button type="submit" variant="secondary">
              Apply
            </Button>
            {filtered ? (
              <Button asChild variant="ghost">
                <Link href="/assets">Reset</Link>
              </Button>
            ) : null}
          </div>
        </form>

        {tag ? (
          <p className="text-xs text-fg-subtle">
            Tagged <span className="text-fg">#{tag}</span> ·{" "}
            <Link href={`/assets?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(kind ? { kind } : {}), ...(projectId ? { project: projectId } : {}) }).toString()}`} className="text-ember-400 hover:underline">
              clear tag
            </Link>
          </p>
        ) : null}

        {assets.length === 0 ? (
          <EmptyState
            icon={<Images />}
            title={filtered ? "No assets match" : "Your library is empty"}
            description={filtered ? "Try a different search or filter." : "Upload reference images, footage, music or voice samples with the panel on the right."}
          />
        ) : (
          <>
            <p className="text-xs text-fg-subtle">
              {assets.length === 120 ? "Showing the 120 most recent matches" : `${assets.length} assets`}
            </p>
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {assets.map((asset) => (
                <li key={asset.id} className="flex">
                  <AssetCard asset={asset} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Panel id="upload" className="h-fit scroll-mt-20 lg:sticky lg:top-20">
        <PanelHeader eyebrow="Upload" title="Add files" />
        <PanelBody>
          <Uploader projects={projects.map((p) => ({ id: p.id, title: p.title }))} defaultProjectId={uploadProject} />
        </PanelBody>
      </Panel>
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]" aria-busy="true" aria-label="Loading assets">
      <div className="flex flex-col gap-5">
        <Skeleton className="h-20" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-60" />
          ))}
        </div>
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}
