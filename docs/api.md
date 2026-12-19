# Studio API

The browser talks only to the same origin. Return values and inputs are described in [the shared types](../lib/types.ts). Responses are private JSON with caching disabled. The API is for the studio UI, with no public client or third-party write access.

## Session and scope

`GET /api/auth` reports `enabled` and `emailEnabled`; the hosted release enables Google and disables email/password. `POST /api/auth` with `{ "action": "google" }` returns an OAuth URL and sets a private PKCE cookie. `/auth/callback` exchanges the provider code and redirects to the studio. Tokens stay in Siftwake-specific host-only HttpOnly cookies; the browser never receives tokens in JSON or stores them in local storage. Other email actions and callbacks require a separate explicit email feature flag.

On each account request, the server verifies the identity with the provider and restricts every workspace operation to that account. Initial sign-in creates an empty workspace once, including under concurrent requests. `setupRequired` remains true until Watchlist saves a valid product, country and research question. Legacy owner keys see only the original studio portfolio; analyst/reviewer keys retain their assigned workspace. Sign-out revokes only the current provider session. Provider account IDs and storage ownership fields are never included in snapshots.

`GET /api/studio` returns a snapshot of the active workspace. Use `?workspace=ID` for a particular project. A scoped account always opens its assigned project. Only the owner receives portfolio summaries across workspaces and the selected project's member list. The server omits stored feed cursors and credentials. Configuration keys and agreement references are hidden from members.

`POST /api/studio` requires JSON. Most actions need the current workspace ID and revision. An example request to reanalyze the sample before any changes follows.

```json
{ "action": "analyze", "workspace": "demo-vidlash", "revision": 1 }
```

The normal result contains `data` with the replacement snapshot and optionally a message, ingestion run, one-time invitation key or Markdown string. A failed request contains an error and a 4xx or 5xx status. Reload on conflict (409) and review the changes before attempting another write. The server never merges conflicting edits automatically.

| Action                   | Fields                                                                                                                                                                                                                    | Who may use it                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| login, local, logout     | Login takes a key. Local opens a trusted loopback session when no owner key or external database is set. Logout returns an empty object.                                                                                  | Session endpoints                                   |
| select, create           | Select takes an ID. Create takes a name, country name or two-letter market code and research question.                                                                                                                    | Authorized scope for selection. Owner for creation. |
| product                  | Full product including decision, market, due date, options and competing products                                                                                                                                         | Owner or analyst                                    |
| note, edit, csv          | A record, a record plus ID, or a CSV string. All require explicit consent. Only manual records can be edited.                                                                                                             | Owner or analyst                                    |
| classify                 | Record ID, topic and sentiment for a flagged or manually reviewed record. The analyst can select a topic from the allowed set or keep the feedback as context only.                                                       | Owner or analyst                                    |
| delete, analyze          | Delete takes an evidence ID. Analyze rebuilds the brief. Deletion at the provider must also be confirmed before later syncs.                                                                                              | Owner or analyst                                    |
| source, policy           | Agreement name and reference, retention days, expiry date, authorization and export permission. A new feed also takes the provider, product, configuration prefix and completeness flag. Policy changes take a source ID. | Owner                                               |
| toggle, disconnect, sync | Source ID. Pause excludes the source. Disconnect removes retained evidence and invalidates dependent decisions.                                                                                                           | Owner                                               |
| invite, revoke           | Name and reviewer or analyst role for an invitation. Revoke takes a member ID.                                                                                                                                            | Owner                                               |
| approve, export          | Current brief required. Export additionally needs approval and permission for every retained source.                                                                                                                      | Owner or reviewer                                   |
| decide                   | Finding ID, action taken, owner, due date, hypothesis, test, metric, baseline, guardrail and notes. Choose test, interview, watch, dismiss or hold. Dismiss and hold need no owner or date.                               | Owner or reviewer                                   |
| ship, outcome            | Decision ID. Only tests can ship. Supply an optional UTC launch date as `shippedAt` (YYYY-MM-DD). Outcomes need a result and follow-up, with optional paired whole-number counts.                                         | Owner or reviewer                                   |
| checkin                  | A Watch or Interview decision ID with the result, optional follow-up, paired counts and optional `nextDue`. Leave the next date empty to finish monitoring.                                                               | Owner or reviewer                                   |
| correctDecision          | Decision ID and the new plan. Earlier values remain visible in correction history. For launched tests, the optional `shippedAt` date corrects a launch and an empty date undoes it.                                       | Owner or reviewer                                   |

## Data flow

- Inputs are validated and normalized before storage. An import can succeed partially. The latest 40 ingestion summaries retain at most ten error descriptions each. Invalid raw rows are discarded.
- Each workspace has a monotonically increasing revision. The private Blob backend encrypts a studio document and enforces ETag conditions. Postgres stores separately encrypted workspace records. Both use a short lease to serialize updates and check the expected workspace revision at commit.
- Analysis runs on approved, enabled, unexpired records. The server verifies evidence spans and deterministically reconstructs counts, comparisons and recommendations before approval or export.
- Changing evidence, a decision or its results clears approval. Metadata corrections preserve decision history and flag affected entries. Replacing the underlying text or identity, deleting a record and policy expiry invalidate linked decisions and clear their details. Exports show all current findings, selected excerpts and the latest applicable decisions. Only approved reports with export rights across all retained sources can be downloaded.
- The production-only Vercel maintenance route requires a separate bearer secret. The optional Inngest route is a separate signed endpoint. It passes workspace identifiers between steps and runs collection and inference on the application server. No approved output is sent to clients automatically.
