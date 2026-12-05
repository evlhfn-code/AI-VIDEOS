import Link from "next/link";
import { GenrePoster } from "@/components/common/genre-poster";
import { RelativeTime } from "@/components/common/relative-time";
import { Badge } from "@/components/ui/badge";
import type { ProjectSummary } from "@/server/services/projects";
import { genreLabel } from "@/shared/domain";
import { formatCount, formatUsd } from "@/shared/format";

export function ProjectCard({ project }: { project: ProjectSummary }) {
  return (
    <Link
      href={`/projects/${project.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-line bg-ink-900/80 shadow-panel transition-[border-color,transform] duration-300 ease-out-expo hover:-translate-y-0.5 hover:border-ember-500/30"
    >
      <GenrePoster genre={project.genre} title={project.title} className="h-28" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{genreLabel(project.genre)}</Badge>
          <span className="text-xs text-fg-subtle">{project.target_duration_s}s</span>
          {project.status === "archived" ? <Badge tone="faint">Archived</Badge> : null}
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-base font-medium text-fg group-hover:text-ember-300">{project.title}</h2>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-fg-subtle">{project.logline ?? project.concept}</p>
        </div>
        <dl className="mt-auto grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
          <div>
            <dt className="text-fg-faint">Episodes</dt>
            <dd className="mt-0.5 text-fg-muted">{formatCount(project.episodeCount)}</dd>
          </div>
          <div>
            <dt className="text-fg-faint">Assets</dt>
            <dd className="mt-0.5 text-fg-muted">{formatCount(project.assetCount)}</dd>
          </div>
          <div>
            <dt className="text-fg-faint">Budget</dt>
            <dd className="mt-0.5 text-fg-muted">
              {project.budget_usd_micros === null ? "None" : formatUsd(project.budget_usd_micros)}
            </dd>
          </div>
        </dl>
        <p className="text-[11px] text-fg-faint">
          Updated <RelativeTime date={project.updated_at} />
        </p>
      </div>
    </Link>
  );
}
