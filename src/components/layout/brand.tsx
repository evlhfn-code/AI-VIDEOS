import { cn } from "@/lib/cn";

/** Product mark: a film frame with a forge spark. Decorative; the wordmark carries the name. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7 shrink-0", className)}>
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="#15151d" stroke="rgb(255 255 255 / 0.12)" />
      <g fill="rgb(255 255 255 / 0.16)">
        <rect x="5.5" y="6" width="2" height="3" rx="0.6" />
        <rect x="5.5" y="14.5" width="2" height="3" rx="0.6" />
        <rect x="5.5" y="23" width="2" height="3" rx="0.6" />
        <rect x="24.5" y="6" width="2" height="3" rx="0.6" />
        <rect x="24.5" y="14.5" width="2" height="3" rx="0.6" />
        <rect x="24.5" y="23" width="2" height="3" rx="0.6" />
      </g>
      <path d="M16 7.5l2.1 6.4 6.4 2.1-6.4 2.1-2.1 6.4-2.1-6.4-6.4-2.1 6.4-2.1z" fill="#ffa86b" />
      <circle cx="16" cy="16" r="1.6" fill="#fff4ea" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="flex items-baseline gap-1.5">
        <span className="type-display text-[1.4rem] text-fg">StoryForge</span>
        <span className="font-mono text-[10px] tracking-[0.16em] text-ember-400">AI</span>
      </span>
    </span>
  );
}
