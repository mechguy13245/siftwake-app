# AI evaluation history

Open **Settings → AI evaluations** as an owner. Run analysis on a sample to create a new trace. Trace history shows the latest twenty runs for that workspace and lets the owner compare timings, score coverage and copy a trace ID. Analyst and reviewer snapshots exclude the history. The history records executions, including unsuccessful validations, independently of whether a draft is subsequently approved.

## What each score measures

- **Findings cited** counts findings whose supporting references resolve to observations. A high value shows that links exist. Inspect the underlying evidence for meaning and quality.
- **Records classified** counts distinct eligible records assigned a named or discovered theme. Multi-topic feedback counts once.
- **With positive experiences** measures the share of findings with a separately cited positive account. Agreement or disagreement with a proposed test requires human judgment. This depends on the input mix.
- **Validation** is one if deterministic checks accepted the draft and zero when analysis or validation failed. A missing denominator shows a dash in the interface. The check cannot establish that the recommendation answers the research question.

The runtime uses the Mastra SDK for a root research span, separate analysis, validation and evaluation spans, and linked scores. The implementation sends only allowlisted stage labels, opaque trace identifiers, durations, technical metadata and aggregate scores. It does not send review text, customer names, quotes, prompts, raw model outputs, workspace names, provider errors or credentials as telemetry. The score exporter runs before a serverless request completes. A flush indicates the SDK finished processing the batch. Use a trace ID in the platform to confirm receipt.

## Mastra

Set `MASTRA_PLATFORM_ACCESS_TOKEN` and `MASTRA_PROJECT_ID` in the server environment for the intended US project. See [Mastra observability](https://mastra.ai/docs/mastra-platform/observability/overview). Filter by service `helion-intel` or search for the ID from the history dialog. Without both values, runs use local scoring. The separate `MASTRA_GATEWAY_API_KEY` is a model gateway credential. Its configuration status is reported separately. Normal analysis uses local MiniLM and incurs no model gateway calls.

The standard `npm run evaluate` command keeps the synthetic evaluation offline. With observability credentials, run `npm run evaluate:tracked` to publish a `synthetic-holdout` trace. It adds two scores for agreement with expected primary topics and agreement of the keyword baseline on the same 60 examples. The evaluation set is synthetic. Real user accuracy remains unmeasured. CI runs the offline version only.

## Supabase

1. Apply [the isolated migration](../supabase/metrics.sql) once using an authorized database administrator. Assign a unique generated password to the new login through a trusted administrative session. Grant it no memberships or additional privileges. Keep the schema outside the Data API's exposed schemas.
2. Use the new login in a transaction pooler URL with username `helion_intel_metrics.PROJECT_REF`. Set server-only `HELION_METRICS_URL` to that URL without query parameters and `HELION_METRICS_CA_BASE64` to the base64-encoded Supabase CA certificate. Set a stable 32-byte base64 `HELION_DATA_KEY` for workspace scoping. See [TLS verification](https://supabase.com/docs/guides/platform/ssl-enforcement).
3. The app uses verified TLS, one query in flight and no prepared statements. The metrics table accepts a keyed workspace digest, a random trace ID, timestamps, numeric counts and rates, and fixed status labels. The app role can insert and read measurements and delete records only after 30 days. Daily maintenance prunes expired rows. The encrypted workspace holds a bounded fallback. History reads exclude measurements older than 30 days. Retention in Mastra is managed separately in that platform.

## Inngest

The Inngest app ID is `helion-intel`. Supply `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, the canonical `HELION_ORIGIN` and a separate `CRON_SECRET`. Leave `INNGEST_DEV` unset. To stage the transition, use `HELION_INNGEST_SYNC=1` while the existing Vercel schedule is active. Register the canonical `/api/inngest` URL with a signed sync or an operator PUT using the maintenance bearer. Inspect the registration response before switching `HELION_SCHEDULER` to `inngest`. Remove the Vercel cron when switching. The handler skips executions while staged.

The scheduler checks for due work every 15 minutes. It passes opaque handles to Inngest. The app resolves each handle privately, rechecks authorization and acquires a lease. Feed cadence remains daily with retry windows. Successful registration does not imply that any publisher accounts are connected.
