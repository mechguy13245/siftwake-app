# Helion Intel • build sequence

19 December 2026 · Public code for private studio workspaces. First release covers internal research, monitoring with authorized inputs, and supervised client pilots. No data brokerage or marketing automation.

1. **Define the decision.** Keep a separate synthetic example for VidLash, a second for Gateleaf and an empty private workspace for real inputs. Capture product, decision, options, region, alternatives and a due date. Show the source and time of every observation.
2. **Run AI locally.** Package a pinned sentence encoder. Extract grounded observations, show praise alongside friction, separate actions people report from observations, group issues and expose the support for each recommendation. Block an unavailable model. Run evaluation on a reserved set.
3. **Control ingestion.** Validate CSV and individual notes, remove contact details, handle edits, repeated imports, duplicate text, revocations and expiry. Poll only contracted or owned sources. Keep Google Maps disabled under ordinary terms. Track feed coverage, missing data, backfill and failures.
4. **Make a defensible brief.** Compute comparable complete windows independently of the model. Present evidence, contradictions, a recommended test or hold, and alternatives. Require citations and a current evidence revision. Let a reviewer inspect, accept or reject before export.
5. **Measure a decision.** Store owner, hypothesis, metric, baseline, guardrails and due date. Support shipping a test, 7/30-day checks, counts and follow-up. Do not infer causation. Include a private rehearsal of the VidLash credit test and Gateleaf research protocol without changing those products.
6. **Protect client boundaries.** Isolate workspaces and roles, gate writes and disclosure, use expiring sessions and restricted exports. Test permissions and stale edits. Keep local storage private. Support external Postgres for hosted operation.
7. **Automate authorized work.** Freshness, daily checks, Monday drafts, idempotent job leases, blocked-source states, retry, delete and pause. Make schedules work locally and support Inngest with explicit deployment configuration.
8. **Verify as a user.** Run model and data tests, typecheck, build and launch the production artifact. Complete desktop, keyboard and mobile workflows including failure, empty and reload states. Report observed results separately from live provider and human validation.
9. **Qualify for launch.** Verify agreements, vendor coverage, deployed access, deletion and restore. Evaluate recommendations with consenting participants before using them to direct a release.

Rerun a failed check after fixing it. Local examples do not establish user demand, network access or predictive accuracy.

## Delivery record

Steps 1–8 have a working local implementation. The founder signs off on step 9 after a real study and supplier validation. See the [verification record](verification.md) for what was exercised. No other product repository needs to run alongside this one.

| Order | Responsibility | Implementation                                                                                                             | Acceptance check                                                                                                  |
| ----- | -------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1     | Studio owner   | Define the question and alternatives in Watchlist. In Studio portfolio check private work separately from fictional cases. | The private VidLash project is empty on first use.                                                                |
| 2     | Analysis       | MiniLM finds related text. Rules extract stated claims and check citations.                                                | A missing or damaged model stops the analysis. An unverified count or citation blocks approval.                   |
| 3     | Collection     | Manual intake, publisher review APIs, approved Reddit posts and a contracted feed share validation, redaction and expiry.  | Confirm the source appears under the intended product. Replay an import and remove a record. Check excluded rows. |
| 4     | Reviewer       | Investigate supporting evidence, contradictions and trend windows. Approve a private report or record a hold.              | A new evidence revision voids approval. Restricted reports cannot be downloaded.                                  |
| 5     | Product owner  | Log a test, choose the baseline and record outcome counts.                                                                 | The seven-day and thirty-day reviews appear after shipment. Expiry invalidates dependent decisions.               |
| 6     | Engineering    | Protect each workspace with encrypted storage, scoped roles, revision checks and expiring keys.                            | A revoked reviewer loses access. Concurrent updates conflict cleanly.                                             |
| 7     | Operations     | Schedule authorized feeds, recovery attempts, expirations and Monday drafts.                                               | Simulated clocks exercise Monday scheduling and duplicate-run protection. Hosted verification remains open.       |
| 8     | QA             | Build with packaged weights, run the isolated HTTP session test, browser suite and synthetic capacity exercise.            | Repeat from a clean installation. Verify the production artifact in the target environment before sharing.        |
| 9     | Owner          | Compare the recommended action to an independent review.                                                                   | Check that the research changes a real decision and that evidence remains traceable.                              |
