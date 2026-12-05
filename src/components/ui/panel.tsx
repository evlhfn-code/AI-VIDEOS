import { cn } from "@/lib/cn";

/** Base surface. Panels stack on the ink background with a hairline border and inner highlight. */
export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-lg border border-line bg-ink-900/80 shadow-panel backdrop-blur-sm", className)}
      {...props}
    />
  );
}

export function PanelHeader({
  title,
  eyebrow,
  action,
  className,
}: {
  title: React.ReactNode;
  eyebrow?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex items-start justify-between gap-4 px-5 pt-4 pb-3", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="type-eyebrow mb-1">{eyebrow}</p> : null}
        <h2 className="truncate text-sm font-medium text-fg">{title}</h2>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function PanelBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("px-5 pb-5", className)} {...props} />;
}
