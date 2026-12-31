# Website-led competitor research

The primary product flow is **enter a website → identify the product → discover relevant competitors → observe changes**. Notes, CSV uploads and manual watchlists are optional ways to add customer evidence. They must not be prerequisites for the initial website research.

## Current behavior

An owner can research a public HTTPS domain in an existing empty private workspace or create and research a new one in a single action. A market is optional for website research and is never inferred from a domain. Customer-evidence analysis still requires explicit market setup.

The server reads the target website, then makes one bounded Anthropic request with live web search. When the page cannot be read directly, the search must establish the product from indexed official sources before comparing competitors. This fallback does not bypass crawl restrictions; the unavailable page remains visible in coverage and has no monitoring baseline. Product identity must be supported by supplied page text or returned official sources. Parked or unidentified domains do not receive an invented landscape.

Every suggested competitor needs an official-domain citation from actual returned search results. There are at most five competitors and ten short vendor observations. Invalid candidates, citations and observations are omitted individually; one unsupported row no longer discards the entire report. One or two verified competitors remain useful partial results. Provider failures, truncated answers and completely ungrounded reports fail explicitly; they never substitute canned competitors.

After source validation, a bounded Wikidata lookup corroborates exact company/product names against listed websites. An unambiguous domain mismatch removes that suggestion and its observations; missing, ambiguous or unavailable directory data leaves a visibly unverified suggestion. A directory match is corroboration, not proof of ownership. Legal suffixes are not guessed away: the observed “Kuehne+Nagel Inc.” association remains unverified when only “Kuehne+Nagel” matches a directory record. The directory stage permits five searches and one batched entity read, at most two concurrent requests and twelve seconds total. It never fetches company URLs or retries a failed lookup. Known tracking/session query parameters are removed from saved citations only after the original returned-source URL has matched; functional query parameters remain.

The reader checks at most ten public pages across the target and competitors. It checks crawl rules, resolves and pins public addresses, revalidates redirects, and enforces request/response limits. Restricted sources remain visibly unavailable. Initial reads establish baselines. Subsequent successful reads produce dated before/after text changes; failed reads preserve earlier baselines. Product text differences are not proof of a better product or of user satisfaction.

Daily monitoring rereads the saved pages without a paid AI call. A fresh competitor search is an explicit owner action. Search observations retain their original dates, while later page changes appear separately. Monitoring can be paused. Source coverage describes the last attempted check and does not imply access to missing platforms.

## Coverage boundaries

- Product websites and search are connected when their checks succeed.
- Reddit feedback requires an approved configured source. Until then, search links are navigation aids and no complaints or sentiment are collected.
- Meta ad collection is not implemented. Ad Library links are searches, not evidence of an active campaign or collected creatives.
- Google Maps collection is not connected. Owned app-review and licensed feeds remain separate explicit source connections.
- Automatic checks run in the background; an open dashboard needs refresh to load subsequent saved results. There is no email, Slack or push notification delivery.

## Configuration and scheduling

Set server-only `SIFTWAKE_ANTHROPIC_API_KEY` in the local ignored environment or production secrets. `SIFTWAKE_RESEARCH_MODEL` optionally overrides the verified default. Never place these in browser-visible variables. One research request permits up to five provider searches, 5,000 output tokens and 95 seconds, with no automatic retries. The larger search budget allows category discovery and official-source verification within the same bounded request. Persistent reservations enforce three research requests per workspace, ten per owner per rolling day, and a five-minute workspace cooldown. Failed attempts count. Manual website checks have a one-minute cooldown.

The local process checks for work after startup and every 15 minutes while it remains running. Hosted Inngest invokes the same lease-protected maintenance path hourly. Website checks become due daily. A supported daily Vercel scheduler compares calendar dates to avoid missing a day when its invocation arrives earlier within the scheduled hour. A workspace can process two existing feeds alongside website checks, or four otherwise, so website monitoring cannot starve feedback collection.

Raw page baselines, monitored targets, account ownership and cost reservations remain server-side in the existing encrypted workspace storage. Client snapshots contain only the structured research and bounded change excerpts. Owners also receive the latest twenty discovery/monitoring diagnostics within thirty days, including safe failure codes and trace IDs. Mastra receives bounded numeric usage, stage timings and grounding checks; no page text, names, URLs, prompts, raw responses or secrets. See `observability.md` for export and receipt semantics. Change history keeps at most 50 records within 90 days. Existing evidence/feed product bindings cannot be relabeled by discovery. Researching another website after a successful scan requires a new workspace.

## Release acceptance

Run the normal verification suite, including the offline discovery rubric, then explicitly run the live matrix in `docs/discovery-evaluations.md`. The older evidence-analysis holdout does not evaluate website discovery. Confirm relevant competitors come from live search, citations open official sources, unavailable pages are visible, and no customer reviews or ads are fabricated. Reload to verify persistence, test pause/resume, and confirm a subsequent page check preserves original observation dates. Verify a second account cannot read or mutate the workspace and that snapshots omit raw baselines and provider keys. Confirm actual Mastra receipt by trace ID; an exporter flush alone is insufficient.

The live matrix covers the six requested products, the schedule.app regression and twenty Y Combinator companies across categories. It reports unavailable or unverified sources separately and does not claim universal coverage. The Vercel release remains in the already coordinated free-plan quota-reset window; do not add another deployment schedule or change billing.
