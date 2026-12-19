# Studio API

The browser talks only to the same origin. Return values and inputs are described in [the shared types](../lib/types.ts). Responses are private JSON with caching disabled. The API is for the studio UI, with no public client or third-party write access.

## Session and scope

`GET /api/studio` returns a snapshot of the active workspace. Use `?workspace=ID` for a particular project. A scoped account always opens its assigned project. Only the owner receives portfolio summaries across workspaces and the selected project's member list. The server omits stored feed cursors and credentials. Configuration keys and agreement references are hidden from members.

`POST /api/studio` requires JSON. Most actions need the current workspace ID and revision. An example request to reanalyze the sample before any changes follows.

```json
{ "action": "analyze", "workspace": "demo-vidlash", "revision": 1 }
```

The normal result contains `data` with the replacement snapshot and optionally a message, ingestion run, one-time invitation key or Markdown string. A failed request contains an error and a 4xx or 5xx status. Reload on conflict (409) and review the changes before attempting another write. The server never merges conflicting edits automatically.

| Action                   | Fields                                                                                                                                                                                                                    | Who may use it                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| login, local, logout     | Login takes a key. Local opens a trusted loopback session when no owner key or external database is set. Logout returns an empty object.                                                                                  | Session endpoints                                   |
| select, create           | Select takes an ID. Create takes a name, two-letter country and research question.                                                                                                                                        | Authorized scope for selection. Owner for creation. |
| product                  | Full product including decision, market, due date, options and competing products                                                                                                                                         | Owner or analyst                                    |
| note, edit, csv          | A record, a record plus ID, or a CSV string. All require explicit consent. Only manual records can be edited.                                                                                                             | Owner or analyst                                    |
| delete, analyze          | Delete takes an evidence ID. Analyze rebuilds the brief. Deletion at the provider must also be confirmed before later syncs.                                                                                              | Owner or analyst                                    |
| source, policy           | Agreement name and reference, retention days, expiry date, authorization and export permission. A new feed also takes the provider, product, configuration prefix and completeness flag. Policy changes take a source ID. | Owner                                               |
| toggle, disconnect, sync | Source ID. Pause excludes the source. Disconnect removes retained evidence and invalidates dependent decisions.                                                                                                           | Owner                                               |
| invite, revoke           | Name and reviewer or analyst role for an invitation. Revoke takes a member ID.                                                                                                                                            | Owner                                               |
| approve, export          | Current brief required. Export additionally needs approval and permission for every retained source.                                                                                                                      | Owner or reviewer                                   |
| decide                   | Finding ID, action taken, owner, due date, hypothesis, test, metric, baseline, guardrail and notes. Choose test, interview, watch, dismiss or hold. Dismiss and hold need no owner or date.                               | Owner or reviewer                                   |
| ship, outcome            | Decision ID. Outcomes include a result, optional follow-up and paired whole-number numerator and denominator.                                                                                                             | Owner or reviewer                                   |

## Data flow

- Inputs are validated and normalized before storage. An import can succeed partially. The latest 40 ingestion summaries retain at most ten error descriptions each. Invalid raw rows are discarded.
- Each workspace has a monotonically increasing revision. The private Blob backend encrypts a studio document and enforces ETag conditions. Postgres stores separately encrypted workspace records. Both use a short lease to serialize updates and check the expected workspace revision at commit.
- Analysis runs on approved, enabled, unexpired records. The server verifies evidence spans and deterministically reconstructs counts, comparisons and recommendations before approval or export.
- Changes to an underlying record clear approval and invalidate dependent decisions. Scheduled jobs also handle expiry. Saving an outcome alone does not change an existing brief.
- The production-only Vercel maintenance route requires a separate bearer secret. The optional Inngest route is a separate signed endpoint. It passes workspace identifiers between steps and runs collection and inference on the application server. No approved output is sent to clients automatically.
