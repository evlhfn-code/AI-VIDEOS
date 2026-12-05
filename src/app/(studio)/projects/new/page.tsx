import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { ProjectForm } from "@/components/projects/project-form";
import { Panel, PanelBody } from "@/components/ui/panel";
import { createProjectAction } from "../actions";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ href: "/projects", label: "Projects" }}
        eyebrow="New project"
        title="Start a production"
        description="A project holds one story world's episodes, characters and assets. You can change any of this later."
      />
      <Panel>
        <PanelBody className="pt-6">
          <ProjectForm action={createProjectAction} mode="create" cancelHref="/projects" />
        </PanelBody>
      </Panel>
    </div>
  );
}
