import Link from "next/link";
import { AssetThumb } from "@/components/common/asset-thumb";
import { Badge, StatusBadge } from "@/components/ui/badge";
import type { AssetWithUrl } from "@/server/services/assets";
import { ASSET_ROLE_LABELS } from "@/shared/domain";
import { formatBytes } from "@/shared/format";

export function AssetCard({ asset }: { asset: AssetWithUrl }) {
  const dims = asset.width && asset.height ? `${asset.width}×${asset.height}` : null;
  return (
    <Link
      href={`/assets/${asset.id}`}
      className="group flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-ink-900/80 transition-colors hover:border-ember-500/30"
    >
      <AssetThumb kind={asset.kind} url={asset.url} durationMs={asset.duration_ms} className="aspect-[4/3]" />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="truncate text-sm text-fg group-hover:text-ember-300">{asset.title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {asset.status !== "ready" ? <StatusBadge kind="asset" status={asset.status} /> : null}
          {asset.role !== "upload" ? <Badge tone="neutral">{ASSET_ROLE_LABELS[asset.role]}</Badge> : null}
          {asset.tags.slice(0, 3).map((tag) => (
            <Badge key={tag} tone="faint" className="px-0">
              #{tag}
            </Badge>
          ))}
        </div>
        <p className="mt-auto text-[11px] text-fg-faint">
          {[formatBytes(asset.size_bytes), dims, asset.mime_type].filter(Boolean).join(" · ")}
        </p>
      </div>
    </Link>
  );
}
