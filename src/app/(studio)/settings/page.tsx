import type { Metadata } from "next";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ProfileForm } from "@/components/settings/profile-form";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { type ProviderMode, resolveAllProviderStatuses } from "@/providers/registry";
import { requireUser } from "@/server/auth";
import { getServerEnv, getSiteUrl } from "@/server/env";
import { getProfile } from "@/server/services/profile";
import { listPricing } from "@/server/services/usage";
import { formatUsd, formatUsdInput } from "@/shared/format";

export const metadata: Metadata = { title: "Settings" };

const MODE_BADGE: Record<ProviderMode, { tone: BadgeTone; label: string }> = {
  live: { tone: "success", label: "Live" },
  mock: { tone: "warning", label: "Mock" },
  missing_credentials: { tone: "danger", label: "Missing key" },
  not_implemented: { tone: "neutral", label: "Not built yet" },
  unconfigured: { tone: "faint", label: "Not configured" },
};

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Your profile, the AI providers each capability uses, and the price table behind cost estimates."
      />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsView />
      </Suspense>
    </>
  );
}

async function SettingsView() {
  const ctx = await requireUser();
  const env = getServerEnv();
  const [profile, pricing] = await Promise.all([getProfile(ctx.supabase, ctx.user.id), listPricing(ctx.supabase)]);
  const providers = resolveAllProviderStatuses(env);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <Panel id="providers" className="scroll-mt-20">
          <PanelHeader eyebrow="Providers" title="Capabilities and their providers" />
          <PanelBody className="flex flex-col gap-4">
            <p className="text-xs leading-relaxed text-fg-subtle">
              Providers are chosen with environment variables on the server and worker. A capability only reports
              <em> Live</em> once its adapter exists and its key is set; adapters arrive with the milestone shown.
              Keys are never displayed here.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-xs">
                <thead className="text-fg-subtle">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 font-normal">Capability</th>
                    <th scope="col" className="py-2 pr-3 font-normal">Provider</th>
                    <th scope="col" className="py-2 pr-3 font-normal">State</th>
                    <th scope="col" className="py-2 pr-3 font-normal">Configuration</th>
                    <th scope="col" className="py-2 text-right font-normal">Milestone</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((p) => (
                    <tr key={p.capability} className="border-b border-line align-top last:border-0">
                      <th scope="row" className="py-3 pr-3 font-normal text-fg">{p.label}</th>
                      <td className="py-3 pr-3 font-mono text-fg-muted">{p.provider ?? "—"}</td>
                      <td className="py-3 pr-3">
                        <Badge tone={MODE_BADGE[p.mode].tone}>{MODE_BADGE[p.mode].label}</Badge>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="text-fg-muted">{p.detail}</p>
                        <p className="mt-1 flex flex-wrap gap-1">
                          {p.requiredEnv.map((name) => (
                            <code key={name} className="rounded-xs bg-white/[0.04] px-1 py-0.5 font-mono text-[10.5px] text-fg-subtle">
                              {name}
                            </code>
                          ))}
                        </p>
                      </td>
                      <td className="py-3 text-right font-mono text-fg-subtle">M{p.milestone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </PanelBody>
        </Panel>

        <Panel id="pricing" className="scroll-mt-20">
          <PanelHeader eyebrow="Costs" title="Price table" />
          <PanelBody>
            {pricing.length === 0 ? (
              <EmptyState
                title="No prices configured"
                description="StoryForge ships without price figures rather than guessing them. Until prices are added from each provider's published pricing (see docs/PROVIDERS.md), calls are recorded with the cost the provider reports, or as unknown."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-xs">
                  <thead className="text-fg-subtle">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-3 font-normal">Provider / model</th>
                      <th scope="col" className="py-2 pr-3 font-normal">Operation</th>
                      <th scope="col" className="py-2 pr-3 text-right font-normal">Price per unit</th>
                      <th scope="col" className="py-2 pr-3 font-normal">Effective</th>
                      <th scope="col" className="py-2 font-normal">Source</th>
                    </tr>
                  </thead>
                  <tbody className="text-fg-muted">
                    {pricing.map((row) => (
                      <tr key={row.id} className="border-b border-line last:border-0">
                        <th scope="row" className="py-2 pr-3 font-normal">
                          <span className="text-fg">{row.provider}</span> <span className="font-mono">{row.model}</span>
                        </th>
                        <td className="py-2 pr-3">{row.operation}</td>
                        <td className="py-2 pr-3 text-right tabular">
                          {formatUsd(row.usd_micros_per_unit, { precise: true })} / {row.unit}
                          {row.is_estimate ? <Badge tone="warning" className="ml-1.5">Estimate</Badge> : null}
                        </td>
                        <td className="py-2 pr-3">{dateFormat.format(new Date(row.effective_from))}</td>
                        <td className="py-2">
                          {row.source_url ? (
                            <a href={row.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ember-400 hover:underline">
                              Pricing page <ExternalLink aria-hidden className="size-3" />
                            </a>
                          ) : (
                            <span className="text-fg-faint">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </PanelBody>
        </Panel>
      </div>

      <div className="flex flex-col gap-6">
        <Panel>
          <PanelHeader eyebrow="Account" title="Profile" />
          <PanelBody className="flex flex-col gap-5">
            <ProfileForm
              defaults={{
                displayName: profile?.display_name ?? "",
                defaultBudget: formatUsdInput(profile?.default_budget_usd_micros),
              }}
            />
            <dl className="border-t border-line pt-4 text-xs">
              <dt className="text-fg-faint">Signed in as</dt>
              <dd className="mt-0.5 truncate text-fg-muted">{ctx.user.email ?? "—"}</dd>
            </dl>
          </PanelBody>
        </Panel>

        <Panel>
          <PanelHeader eyebrow="Runtime" title="Environment" />
          <PanelBody>
            <dl className="flex flex-col gap-3 text-xs">
              <EnvRow label="Mode" value={env.NODE_ENV} />
              <EnvRow label="Mock providers in production" value={env.ALLOW_MOCK_PROVIDERS ? "Allowed" : "Refused"} />
              <EnvRow label="Supabase API" value={env.NEXT_PUBLIC_SUPABASE_URL} mono />
              <EnvRow label="Auth email links" value={getSiteUrl() ?? "Supabase Site URL"} mono />
              <EnvRow label="Worker" value="pnpm worker" mono />
            </dl>
          </PanelBody>
        </Panel>
      </div>
    </div>
  );
}

function EnvRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-fg-faint">{label}</dt>
      <dd className={mono ? "truncate font-mono text-[11px] text-fg-muted" : "truncate text-fg-muted"}>{value}</dd>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-3" aria-busy="true" aria-label="Loading settings">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-48" />
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}
