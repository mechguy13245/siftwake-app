# Website-led competitor research

The primary product flow is **enter a website → identify the product → discover relevant competitors → observe changes**. Notes, CSV uploads and manual watchlists are optional ways to add customer evidence. They must not be prerequisites for the initial website research.

## Current behavior

An owner can research a public HTTPS domain in an existing empty private workspace or create and research a new one in a single action. A market is optional for website research and is never inferred from a domain. Customer-evidence analysis still requires explicit market setup.

The server reads the target website, then makes one bounded Anthropic request with live web search. Results must identify the target from supplied page text, cite actual returned search URLs, and provide an official-domain citation for each suggested competitor. There are at most five competitors and ten short vendor observations. Provider failures, truncated answers and unverified citations produce an explicit failed or partial state; they never substitute canned competitors.

The reader checks at most ten public pages across the target and competitors. It checks crawl rules, resolves and pins public addresses, revalidates redirects, and enforces request/response limits. Restricted sources remain visibly unavailable. Initial reads establish baselines. Subsequent successful reads produce dated before/after text changes; failed reads preserve earlier baselines. Product text differences are not proof of a better product or of user satisfaction.

Daily monitoring rereads the saved pages without a paid AI call. A fresh competitor search is an explicit owner action. Search observations retain their original dates, while later page changes appear separately. Monitoring can be paused. Source coverage describes the last attempted check and does not imply access to missing platforms.

## Coverage boundaries

- Product websites and search are connected when their checks succeed.
- Reddit feedback requires an approved configured source. Until then, search links are navigation aids and no complaints or sentiment are collected.
- Meta ad collection is not implemented. Ad Library links are searches, not evidence of an active campaign or collected creatives.
- Google Maps collection is not connected. Owned app-review and licensed feeds remain separate explicit source connections.
- Automatic checks run in the background; an open dashboard needs refresh to load subsequent saved results. There is no email, Slack or push notification delivery.

## Configuration and scheduling

Set server-only `SIFTWAKE_ANTHROPIC_API_KEY` in the local ignored environment or production secrets. `SIFTWAKE_RESEARCH_MODEL` optionally overrides the verified default. Never place these in browser-visible variables. One search permits up to three provider searches, 5,000 output tokens and 95 seconds, with no automatic retries. Persistent reservations enforce three searches per workspace, ten per owner per rolling day, and a five-minute workspace cooldown. Failed attempts count. Manual website checks have a one-minute cooldown.

The local process checks for work after startup and every 15 minutes while it remains running. Hosted Inngest invokes the same lease-protected maintenance path. Website checks become due daily. A supported daily Vercel scheduler compares calendar dates to avoid missing a day when its invocation arrives earlier within the scheduled hour. A workspace can process two existing feeds alongside website checks, or four otherwise, so website monitoring cannot starve feedback collection.

Raw page baselines, monitored targets, account ownership and cost reservations remain server-side in the existing encrypted workspace storage. Client snapshots contain only the structured research and bounded change excerpts. Change history keeps at most 50 records within 90 days. Existing evidence/feed product bindings cannot be relabeled by discovery. Researching another website after a successful scan requires a new workspace.

## Release acceptance

Run the normal verification suite and a real URL-first scan against an unfamiliar product category. Confirm relevant competitors come from live search, citations open official sources, unavailable pages are visible, and no customer reviews or ads are fabricated. Reload to verify persistence, test pause/resume, and confirm a subsequent page check preserves original observation dates. Verify a second account cannot read or mutate the workspace and that snapshots omit raw baselines and provider keys.

For this release the public target is `xpectraflow.com`, a hardware test and sensor-data product. It must not inherit the fictional video-editor examples. The Vercel release remains in the already coordinated free-plan quota-reset window; do not add another deployment schedule or change billing.
