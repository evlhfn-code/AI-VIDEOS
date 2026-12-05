/* eslint-disable @next/next/no-img-element -- signed Storage URLs expire hourly; the image optimizer would cache dead URLs. */
import { AudioLines, FileQuestion, FileText, ImageIcon, Video } from "lucide-react";
import { cn } from "@/lib/cn";
import type { AssetKind } from "@/shared/domain";
import { formatTimecode } from "@/shared/format";

const KIND_ICONS = { image: ImageIcon, video: Video, audio: AudioLines, document: FileText, other: FileQuestion };

/** Preview tile for an asset: the image itself, a video's first frame, or a kind icon. */
export function AssetThumb({
  kind,
  url,
  durationMs,
  className,
}: {
  kind: AssetKind;
  url: string | null;
  durationMs?: number | null;
  className?: string;
}) {
  const Icon = KIND_ICONS[kind];
  return (
    <div className={cn("relative overflow-hidden bg-ink-800", className)}>
      {kind === "image" && url ? (
        <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : kind === "video" && url ? (
        // "#t=0.1" asks the browser to decode a frame for the poster; nothing plays.
        <video src={`${url}#t=0.1`} preload="metadata" muted playsInline className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center text-fg-faint">
          <Icon aria-hidden className="size-6" />
        </div>
      )}
      {durationMs ? (
        <span className="absolute right-1.5 bottom-1.5 rounded-xs bg-ink-950/80 px-1 py-0.5 font-mono text-[10px] text-fg-muted">
          {formatTimecode(durationMs)}
        </span>
      ) : null}
    </div>
  );
}
