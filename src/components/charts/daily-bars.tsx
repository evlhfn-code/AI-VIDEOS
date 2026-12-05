import { cn } from "@/lib/cn";
import { niceCeiling } from "./scale";

export interface DailyPoint {
  /** UTC calendar day, YYYY-MM-DD. */
  day: string;
  value: number;
  /** Extra context for the tooltip and table (e.g. the request count on a spend chart). */
  detail?: string;
}

const dayLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (day: string) => dayLabel.format(new Date(`${day}T00:00:00Z`));

/**
 * Single-series column chart for daily totals, rendered on the server. Thin columns (≤24px) with
 * a 4px rounded data end, square on the baseline, separated by a 2px gap; hairline gridlines at
 * the nice maximum and its midpoint. Each day's column is its hover target, and the same figures
 * are available in the table view below the chart.
 */
export function DailyBars({
  label,
  data,
  formatValue,
  className,
}: {
  /** What is plotted, e.g. "Known spend per day". Used for the accessible name and the table. */
  label: string;
  data: DailyPoint[];
  formatValue: (value: number) => string;
  className?: string;
}) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const top = niceCeiling(max);
  const peak = data.reduce<DailyPoint | null>((best, d) => (d.value > (best?.value ?? 0) ? d : best), null);
  const summary = peak
    ? `${label}, ${formatDay(data[0].day)} to ${formatDay(data[data.length - 1].day)}. Highest: ${formatValue(peak.value)} on ${formatDay(peak.day)}.`
    : `${label}: nothing recorded in this period.`;

  return (
    <figure className={cn("flex flex-col gap-2", className)}>
      <div className="flex gap-3">
        <div aria-hidden className="relative w-12 shrink-0 text-right text-[11px] text-fg-subtle tabular">
          <span className="absolute top-0 right-0 -translate-y-1/2">{formatValue(top)}</span>
          <span className="absolute top-1/2 right-0 -translate-y-1/2">{formatValue(top / 2)}</span>
          <span className="absolute right-0 bottom-0 translate-y-1/2">{formatValue(0)}</span>
        </div>
        <div role="img" aria-label={summary} className="relative h-40 flex-1">
          <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-viz-grid" />
          <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-viz-grid" />
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-viz-axis" />
          <div className="absolute inset-0 flex items-end gap-0.5">
            {data.map((d, i) => {
              const pct = top > 0 ? (d.value / top) * 100 : 0;
              const align = i < 3 ? "left-0" : i > data.length - 4 ? "right-0" : "left-1/2 -translate-x-1/2";
              return (
                <div key={d.day} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
                  {d.value > 0 ? (
                    <div
                      className="w-full max-w-6 rounded-t-[4px] bg-viz-series transition-colors duration-150 group-hover:bg-ember-400"
                      style={{ height: `max(2px, ${pct}%)` }}
                    />
                  ) : null}
                  <div
                    className={cn(
                      "pointer-events-none absolute bottom-full z-10 mb-2 rounded-md border border-line-strong bg-ink-850 px-2.5 py-1.5 text-xs whitespace-nowrap opacity-0 shadow-panel transition-opacity group-hover:opacity-100",
                      align,
                    )}
                  >
                    <p className="font-semibold text-fg">{formatValue(d.value)}</p>
                    <p className="text-fg-subtle">
                      {formatDay(d.day)}
                      {d.detail ? ` · ${d.detail}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {data.length > 0 ? (
        <div aria-hidden className="ml-15 flex justify-between text-[11px] text-fg-subtle">
          <span>{formatDay(data[0].day)}</span>
          <span>{formatDay(data[data.length - 1].day)}</span>
        </div>
      ) : null}
      <details className="group/table ml-15 text-xs">
        <summary className="cursor-pointer text-fg-subtle select-none hover:text-fg-muted">View as table</summary>
        <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-line">
          <table className="w-full text-left">
            <caption className="sr-only">{label}</caption>
            <thead className="sticky top-0 bg-ink-850 text-fg-subtle">
              <tr>
                <th scope="col" className="px-3 py-1.5 font-normal">Day</th>
                <th scope="col" className="px-3 py-1.5 text-right font-normal">Value</th>
                <th scope="col" className="px-3 py-1.5 font-normal">Detail</th>
              </tr>
            </thead>
            <tbody className="tabular text-fg-muted">
              {data.map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-3 py-1">{formatDay(d.day)}</td>
                  <td className="px-3 py-1 text-right text-fg">{formatValue(d.value)}</td>
                  <td className="px-3 py-1">{d.detail ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
