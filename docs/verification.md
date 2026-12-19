# Verification record

19 December 2026 · Local macOS, Node 22.23.4, production Next.js build, embedded PGlite, real MiniLM CPU inference and Chromium.

## Reproduce

```sh
npm ci
npx playwright install chromium
npm run verify
npm run check:capacity
```

Use a separate checkout or stop the running app before replacing its production build. The verification command runs type checking, model integrity checks, unit and integration tests, evaluation, a production build, route tracing, a signed-session smoke test and browser tests. Temporary test databases are separate from the local studio.

## Observed results

| Check                           | Result                                                                                                                                                                                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean dependency installation   | Passed. npm printed peer dependency warnings for transitive OpenTelemetry packages and a node-domexception deprecation warning. No forced peer overrides were added.                                                                                                              |
| TypeScript and production build | Passed on the working tree and again in a fresh directory with locked dependencies and verified model assets.                                                                                                                                                                     |
| Unit and integration tests      | 53 passed. Includes analysis, connectors, studio roles, private storage, scheduler authentication, Mastra data minimization, evaluation history and Inngest registration.                                                                                                         |
| Model evaluation                | 57 of 60 synthetic primary topics matched the expected label. The keyword baseline matched 46. Both examples and rules were authored for this project, so this is a development check. See [evaluation details](evaluation.md).                                                   |
| Route packaging                 | All three API traces included all five verified model files and passed the check for private data paths. Missing model files also fail the inference test.                                                                                                                        |
| Production session              | Anonymous access denied with an owner key, owner login and session flags checked, reviewer limited to their assigned workspace, revocation enforced and hosted scheduler inactive.                                                                                                |
| Browser workflows               | 8 passed on the clean build, including owner-only evaluation history on mobile. Covered decision, counterpoint, outcome, Markdown export, private import, replay, deletion, mobile switching, source gates, practice, sign-out, comparisons, release windows and owner portfolio. |
| Local startup                   | The studio returned a VidLash example with 37 fictional records, a separate empty private VidLash project and a Gateleaf example with eight fictional records. Checked desktop and phone layouts.                                                                                 |
| Storage and scheduling          | Workspace data survived closing and reopening the embedded database. Tests exercised lease conflicts, expiry, scope, revoked sessions, owner key changes and weekly scheduling.                                                                                                   |

### Capacity exercise

Three successive CSV imports of 500 distinct short synthetic reviews used the actual model and database. On this machine the final batch took 15.4 seconds to reanalyze all 1,500 records. The response at that size contained 1,009,658 bytes. Replaying the final batch produced 500 duplicates and adding a 1,501st record failed without increasing the count. This is a single-user test of short reviews. Larger text, many concurrent accounts, slow providers and serverless limits still need separate testing.

## Integration checks

An isolated synthetic analysis exercised the hosted Supabase connection with the restricted role. A separate read returned the matching trace ID. The Mastra platform accepted both signal batches, and a read by trace ID returned the research span, three stages and four linked scores. A separate tracked holdout returned six scores, including the model and keyword baseline comparisons. These remote checks use server credentials separately from CI. No sample record text was included in the telemetry payload.

## Outside this verification

- Real network ingestion needs signed access and valid publisher or supplier credentials. Provider transports were mocked. No real review, interview or customer event was used for testing.
- Local tests do not exercise external Postgres, actual cron delivery, provider quotas, backup restore or production credential rotation. Hosted provider tests are separate from this local suite.
- Human agreement, decision quality, field performance, commercial pricing, participant recruitment, paid pilots and downstream product effects remain open. The [launch plan](build-plan.md) describes the next checks.
- The internal app uses in-process inference and deterministic TypeScript counts backed by encrypted workspace records. External notifications, arbitrary website crawling, cross-service identity matching, billing and public distribution are outside this release.
