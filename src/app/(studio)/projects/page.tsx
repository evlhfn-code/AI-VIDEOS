import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FolderOpen, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ProjectCard } from "@/components/projects/project-card";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { listProjects } from "@/server/services/projects";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  return (
    <>
      <PageHeader
        eyebrow="Library"
        title="Projects"
        description="Each project is one story world: its episodes, characters and reference assets."
        actions={
          <Button asChild variant="primary">
            <Link href="/projects/new">
              <Plus aria-hidden />
              New project
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<ProjectsSkeleton />}>
        <ProjectList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ProjectList({ searchParams }: Pick<PageProps<"/projects">, "searchParams">) {
  const { status: rawStatus } = await searchParams;
  const status = rawStatus === "archived" ? "archived" : "active";
  const { supabase } = await requireUser();
  const projects = await listProjects(supabase, { status });

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Project status" className="flex gap-1 border-b border-line">
        {(["active", "archived"] as const).map((s) => (
          <Link
            key={s}
            href={s === "active" ? "/projects" : "/projects?status=archived"}
            aria-current={s === status ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 pb-2.5 text-sm capitalize transition-colors",
              s === status ? "border-ember-500 text-fg" : "border-transparent text-fg-subtle hover:text-fg-muted",
            )}
          >
            {s}
          </Link>
        ))}
      </nav>

      {projects.length === 0 ? (
        status === "active" ? (
          <EmptyState
            icon={<FolderOpen />}
            title="No projects yet"
            description="Create a project with a concept, genre and target length. The story engine arrives in Milestone 2."
            action={
              <Button asChild variant="primary" size="sm">
                <Link href="/projects/new">New project</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState title="No archived projects" description="Archived projects keep every episode and asset." />
        )
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id} className="flex">
              <ProjectCard project={project} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProjectsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading projects">
      <Skeleton className="h-9 w-48" />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-72" />
        ))}
      </div>
    </div>
  );
}
