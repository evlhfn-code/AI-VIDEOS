import { cn } from "@/lib/cn";
import type { Genre } from "@/shared/domain";

/** Decorative key-art gradient per genre, used until a project has a cover image. */
const GRADIENTS: Record<Genre, string> = {
  overpowered_protagonist: "from-[#3a1d0b] via-[#7a3412] to-[#f58a45]",
  fantasy: "from-[#0d1f2a] via-[#1d4b5c] to-[#6fd2ea]",
  dark_fantasy: "from-[#120b16] via-[#3b1a35] to-[#8f3b5e]",
  supernatural: "from-[#0c1018] via-[#24304d] to-[#7d8cc4]",
  revenge: "from-[#1a0808] via-[#5a1414] to-[#d24a3a]",
  reincarnation: "from-[#101a12] via-[#28503a] to-[#8fd6a8]",
  psychological_horror: "from-[#0a0a0c] via-[#25222b] to-[#6c6378]",
  mystery: "from-[#0b0e16] via-[#1d2a44] to-[#c9a35a]",
  science_fiction: "from-[#06141a] via-[#0f3d4d] to-[#3fb6d6]",
  action: "from-[#1c0f05] via-[#6b2a0a] to-[#ffb36b]",
  comedy: "from-[#1c1505] via-[#6b520f] to-[#f2c14e]",
};

export function GenrePoster({ genre, title, className }: { genre: Genre; title: string; className?: string }) {
  const initial = title.trim().charAt(0).toUpperCase() || "·";
  return (
    <div aria-hidden className={cn("relative overflow-hidden bg-gradient-to-br", GRADIENTS[genre], className)}>
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_80%_0%,rgb(255_255_255/0.18),transparent_55%)]" />
      <span className="type-display absolute right-3 bottom-1 text-6xl text-white/25">{initial}</span>
    </div>
  );
}
