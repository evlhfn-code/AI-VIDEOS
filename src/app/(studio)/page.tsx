import Link from "next/link";
import { Suspense } from "react";
import { Plus, Upload } from "lucide-react";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { getDashboardData } from "@/server/services/dashboard";

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        eyebrow="Studio overview"
        title="Dashboard"
        description="Productions, assets, background jobs and provider spend across your workspace."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/assets">
                <Upload aria-hidden />
                Upload
              </Link>
            </Button>
            <Button asChild variant="primary">
              <Link href="/projects/new">
                <Plus aria-hidden />
                New project
              </Link>
            </Button>
          </>
        }
      />
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const { supabase } = await requireUser();
  return <DashboardView data={await getDashboardData(supabase)} />;
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading dashboard">
      <Skeleton className="h-28" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-72 lg:col-span-2" />
        <Skeleton className="h-72" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 lg:col-span-2" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
