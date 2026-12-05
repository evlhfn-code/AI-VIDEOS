import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  back,
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-5 pb-8 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="mb-4 inline-flex items-center gap-1.5 text-xs text-fg-subtle transition-colors hover:text-fg"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {back.label}
          </Link>
        ) : null}
        {eyebrow ? <p className="type-eyebrow mb-2">{eyebrow}</p> : null}
        <h1 className="type-display text-[2.5rem] break-words text-fg sm:text-[2.75rem]">{title}</h1>
        {description ? <div className="mt-2.5 max-w-2xl text-sm leading-relaxed text-fg-muted">{description}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageHeaderSkeleton({ withBack = false }: { withBack?: boolean }) {
  return (
    <div className="flex flex-col gap-3 pb-8">
      {withBack ? <Skeleton className="mb-2 h-3 w-24" /> : null}
      <Skeleton className="h-3 w-28" />
      <Skeleton className="h-11 w-72 max-w-full" />
      <Skeleton className="h-4 w-96 max-w-full" />
    </div>
  );
}
