import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/page-header";
import { ProjectForm } from "@/components/projects/project-form";
import { Skeleton } from "@/components/ui/feedback";
import { Panel, PanelBody } from "@/components/ui/panel";
import { requireUser } from "@/server/auth";
import { getProject } from "@/server/services/projects";
import { formatUsdInput } from "@/shared/format";
import { isUuid } from "@/shared/ids";
import { updateProjectAction } from "../../actions";

export const metadata: Metadata = { title: "Edit project" };

export default function EditProjectPage({ params }: PageProps<"/projects/[projectId]/edit">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense
        fallback={
          <>
            <PageHeaderSkeleton withBack />
            <Skeleton className="h-[34rem]" />
          </>
        }
      >
        <EditProject params={params} />
      </Suspense>
    </div>
  );
}

async function EditProject({ params }: Pick<PageProps<"/projects/[projectId]/edit">, "params">) {
  const { projectId } = await params;
  if (!isUuid(projectId)) notFound();
  const { supabase } = await requireUser();
  const project = await getProject(supabase, projectId);
  if (!project) notFound();

  return (
    <>
      <PageHeader back={{ href: `/projects/${project.id}`, label: project.title }} eyebrow="Edit project" title={project.title} />
      <Panel>
        <PanelBody className="pt-6">
          <ProjectForm
            action={updateProjectAction.bind(null, project.id)}
            mode="edit"
            cancelHref={`/projects/${project.id}`}
            defaults={{
              title: project.title,
              concept: project.concept,
              logline: project.logline ?? "",
              genre: project.genre,
              targetDurationS: String(project.target_duration_s),
              tone: project.tone ?? "",
              budget: formatUsdInput(project.budget_usd_micros),
            }}
          />
        </PanelBody>
      </Panel>
    </>
  );
}
