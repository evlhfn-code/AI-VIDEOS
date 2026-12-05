import { formatRelative } from "@/shared/format";

const absolute = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

/** "3h ago", with the exact UTC time on hover. Server-rendered at request time. */
export function RelativeTime({ date, className }: { date: string; className?: string }) {
  return (
    <time dateTime={date} title={`${absolute.format(new Date(date))} UTC`} className={className}>
      {formatRelative(date)}
    </time>
  );
}
