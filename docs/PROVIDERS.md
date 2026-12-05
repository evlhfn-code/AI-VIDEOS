# Providers

Every external AI service sits behind an interface, so the rest of the application never imports
a vendor SDK and a provider can be replaced without rewriting the pipeline. The code is in
[`src/providers/`](../src/providers/).

**Status:** Milestone 1 ships the interfaces, the registry, cost estimation and the usage ledger.
**No adapter exists yet, mock or real.** A configured provider therefore reports
`not_implemented` on the Settings page until its adapter lands.

## Capabilities

| Capability | Interface | Planned providers | Milestone |
|---|---|---|---|
| `llm`: story, script, storyboard text | `LanguageModelProvider`: `generateText`, `generateObject` (zod-validated JSON) | Anthropic (Claude API), mock | 2 |
| `image`: text-to-image with reference images | `ImageProvider`: `generate` | to be chosen, mock | 3 |
| `video`: image-to-video | `VideoProvider`: `submit`, `poll` (asynchronous) | to be chosen, mock | 4 |
| `voice`: narration and dialogue | `VoiceProvider`: `listVoices`, `synthesize` (optional word timings) | ElevenLabs, mock | 4 |
| `audio`: sound effects and music | `AudioProvider`: `generateSoundEffect`, `generateMusic?` | ElevenLabs, mock | 4 |

Each adapter declares **capabilities**, and callers check them instead of assuming. For example,
`ImageCapabilities` lists `referenceImages`, `maxReferenceImages`, `aspectRatios`,
`negativePrompt` and `seed`; `VideoCapabilities` lists `imageToVideo`, `durationsSeconds`,
`motionIntensity` and `async`. Character consistency depends on this: the pipeline passes approved
reference images only to providers that accept them, and asks for nothing a provider can't do.

## The registry

`src/providers/registry.ts` reads the configuration and reports one status per capability. It
reports **environment variable names only, never their values**.

| Mode | Meaning |
|---|---|
| `unconfigured` | No provider chosen (`LLM_PROVIDER` etc. unset) or an unknown name. |
| `not_implemented` | A provider is chosen but its adapter doesn't exist yet. |
| `missing_credentials` | The adapter exists but a required key is not set. |
| `mock` | The deterministic development adapter. No credits are spent. |
| `live` | A real adapter with its credentials. |

An adapter is marked `implemented: true` only once it exists **and** has been exercised against
the real provider. The registry never reports `live` for an untested integration.

### Configuration

| Variable | Values | Needed from |
|---|---|---|
| `LLM_PROVIDER` | `anthropic`, `mock` | Milestone 2 |
| `ANTHROPIC_API_KEY` | secret | Milestone 2, with `LLM_PROVIDER=anthropic` |
| `ANTHROPIC_MODEL` | model id (optional; the adapter defines a default) | Milestone 2 |
| `IMAGE_PROVIDER` | `mock` (real providers are added in Milestone 3) | Milestone 3 |
| `VIDEO_PROVIDER` | `mock` (real providers are added in Milestone 4) | Milestone 4 |
| `VOICE_PROVIDER`, `AUDIO_PROVIDER` | `elevenlabs`, `mock` | Milestone 4 |
| `ELEVENLABS_API_KEY` | secret | Milestone 4, with `elevenlabs` |
| `ALLOW_MOCK_PROVIDERS` | `true` / `false` (default) | always |

Keys are read only by server code and the worker, never with a `NEXT_PUBLIC_` prefix.

### Mock providers

Mock adapters arrive with the milestone that first needs each capability. They:

- produce deterministic local output and never call the network;
- write usage rows with `is_mock = true`, `cost_source = 'mock'` and a cost of 0;
- trigger a persistent **Mock providers** badge in the app header whenever any capability is set
  to `mock`;
- are refused in production: the worker exits at start-up when `NODE_ENV=production` and a mock is
  configured, unless `ALLOW_MOCK_PROVIDERS=true`.

## Usage and cost

Every adapter call returns a `UsageReport` with its result:

```ts
interface UsageReport {
  provider: string;               // "anthropic"
  model: string;                  // the exact model id billed
  operation: string;              // "messages", "tts", "image.generate", …
  units: Record<string, number>;  // { input_tokens: 812, output_tokens: 1450 }
  credits?: number;               // for providers that bill in credits
  reportedCostUsdMicros?: number; // when the provider reports a cost for the call
  isMock: boolean;
}
```

The caller passes it to `recordUsage(admin, context, usage)`, the **only** write path into
`api_usage`. Failed calls are recorded too (with `error`) when the provider may have charged for
them. The cost comes from `estimateCost()`, in this order:

1. **Mock call:** cost 0, source `mock`.
2. **The provider reported a cost:** that figure, source `provider_reported`.
3. **Every consumed unit has a price in effect on the day of the call:** the sum of units × unit
   price, source `price_table_estimate`.
4. **Otherwise:** cost `null`, source `unknown`. A call with no price is *unknown*, never free.

The dashboard shows known spend next to the number of calls whose cost is unknown, and what share
of the known spend is a price-table estimate. Project pages show known spend and flag any calls
with an unknown cost.

### Adding prices

The price table starts empty on purpose. Add rows with SQL: in the hosted project's SQL editor, or
locally in Supabase Studio (http://127.0.0.1:54323) or `psql`. Take figures from the provider's
**published** pricing page.

```sql
insert into public.provider_pricing
  (provider, model, operation, unit, usd_micros_per_unit, is_estimate, source_url, effective_from, notes)
values
  ('<provider>', '<exact model id>', '<operation>', '<unit>', <micro-USD per unit>,
   false, '<pricing page URL>', '<YYYY-MM-DD>', '<anything a reader should know>');
```

- `provider`, `model`, `operation` and `unit` must match exactly what the adapter reports in its
  `UsageReport`. Each adapter's section below will list its unit names when it is implemented.
- Convert to micro-USD per single unit (1 USD = 1,000,000 micro-USD):

  | Published as | Store as `usd_micros_per_unit` |
  |---|---|
  | $X per 1M tokens | X |
  | $X per 1K tokens | X × 1,000 |
  | $X per 1K characters | X × 1,000 |
  | $X per second or per image | X × 1,000,000 |

  The column is `numeric(20,6)`, so fractions of a micro-dollar are kept.
- Set `is_estimate = false` only for figures copied from published pricing, and always fill in
  `source_url`. Anything else (negotiated rates, figures derived from credits, guesses) is
  `is_estimate = true`. The Settings page labels those rows *Estimate*.
- When a price changes, insert a new row with a new `effective_from` instead of editing the old
  one. Recorded costs are computed when each call is made, so history stays exact.
- Every billed unit needs a price, or the call's cost is `unknown`. For example, if a provider
  bills cached input tokens at a different rate, the adapter reports them as their own unit and
  each unit gets its own row.

## Errors and retries

Adapters throw `ProviderError(provider, message, { retryable, status })`.
`ProviderError.fromStatus` treats 408, 409, 429 and 5xx as retryable and other 4xx as permanent.
The worker turns retryable errors into a queue retry with exponential backoff (see
[PIPELINE.md](PIPELINE.md#retries-and-backoff)). Permanent errors fail the job immediately.
Dedicated rate limiting (per-provider concurrency and request budgets) is planned for
Milestone 4.

## Adding an adapter

1. Implement the capability's interface in `src/providers/adapters/<provider>.ts`. Keep the vendor
   SDK or HTTP client inside that file.
2. Declare `capabilities` accurately: the minimum guaranteed behaviour, not the best case.
3. Return a `UsageReport` from every call, with the exact model id and one entry in `units` for
   each billed quantity. Fill `reportedCostUsdMicros` or `credits` when the provider returns them.
4. Map failures to `ProviderError`. Validate responses with zod before trusting them.
5. Register the provider in `registry.ts` with its required env vars, and add those vars to
   `src/config/env-schema.ts` and `.env.example`.
6. Test it:
   - unit tests against recorded or synthetic responses, which spend nothing;
   - then, **with the user's approval for the spend**, one manual call to the real API.

   Only then set `implemented: true`.
7. Document the adapter below: its operations, unit names, capabilities, limits and pricing page.

## Adapters

None yet. Each adapter gets a section here when it lands.
