import { Brand } from "@/components/layout/brand";
import { PHASE_LABELS, STAGES, type StagePhase } from "@/shared/domain";

const PHASES = Object.keys(PHASE_LABELS) as StagePhase[];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden border-r border-line lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(800px_500px_at_20%_10%,rgb(245_138_69/0.14),transparent_60%),radial-gradient(700px_500px_at_90%_100%,rgb(63_182_214/0.08),transparent_60%)]"
        />
        <Brand className="relative" />

        <div className="relative max-w-lg">
          <p className="type-display text-[3.25rem] leading-[1.02] text-fg">
            From one idea to a finished <em className="text-ember-300">vertical short</em>.
          </p>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-fg-muted">
            StoryForge runs concept, story, characters, storyboards, generation, voice and edit as one
            production pipeline, and stops for your approval before anything expensive happens.
          </p>
        </div>

        <ol className="relative grid grid-cols-4 gap-4" aria-label="Production pipeline">
          {PHASES.map((phase, i) => (
            <li key={phase} className="border-t border-line-strong pt-3">
              <p className="font-mono text-[10px] text-fg-faint">0{i + 1}</p>
              <p className="mt-1 text-sm text-fg">{PHASE_LABELS[phase]}</p>
              <p className="mt-0.5 text-xs text-fg-subtle">
                {STAGES.filter((s) => s.phase === phase).length} stages
              </p>
            </li>
          ))}
        </ol>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm motion-safe:animate-page-in">
          <Brand className="mb-10 lg:hidden" />
          {children}
        </div>
      </main>
    </div>
  );
}
