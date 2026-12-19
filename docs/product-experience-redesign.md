# Siftwake product experience redesign

## Goal and observed problem

Make website → competitor landscape → monitoring → investigation the primary journey. Preserve the separate customer-evidence, decision, approval and export workflow.

Four role reviews covered product management, UX, visual design and jobs to be done. On the supplied Zomato workspace at 1280 × 800, the old report was 3,014px tall; competitors started at y849 and source coverage at y2506. It contained 3 competitor suggestions and 6 website observations, but the shell called it “Decision brief” with “Evidence 0.” URL-only research also retained a customer-research setup flag, causing duplicate setup/report content.

## User questions

1. Who competes with this product, and why were they suggested?
2. What changed since the last successful website check?
3. What do competitors offer or charge, and what source supports that?
4. Is monitoring active, when will it run, and which sources are missing?
5. What customer feedback supports a decision, and what should the team investigate?

## Implementation plan

1. **Navigation and product model.** Keep existing `#brief` links as the monitoring Overview; introduce `#report` for the customer Decision brief. Website observations and customer evidence stay distinct. Existing saved research remains usable without completing optional customer-research market setup.
2. **Monitoring dashboard.** Replace the long report with compact product identity, real metric links, monitoring controls and focused Overview / Competitors / Updates / Product insights / Coverage views. Collapse rerun settings after research. Retain full source details, dated observations, limitations and before/after changes behind focused views or disclosures.
3. **Visual system.** Dark navigation rail, calm off-white canvas, independent white cards, indigo actions, restrained operational colors, stronger headings, and consistent spacing. Use existing local fonts and brand assets.
4. **Research loader.** Shared animated source map in creation and reruns; rotate truthful research themes every five seconds and show elapsed time separately. Monitoring gets distinct copy. No fake percentages, finished stages or collection claims for ads/reviews. Preserve form drafts after failure and respect reduced motion.
5. **Supporting screens.** Separate website coverage from customer feeds in Sources. Make Watchlist and market setup concise. Group advanced settings and source configuration details. Preserve roles, permissions, imports, decisions, approval and export behavior.
6. **Verification and release.** Independent interaction/visual review plus existing regression suites. Cover desktop/mobile, keyboard, reduced motion, long content, failed/pending/successful research, route restoration and data preservation. Refresh the isolated localhost build using the existing private data directory, then commit/push and replace the existing scheduled release handoff.

## Acceptance criteria

- Real competitor information is visible in the first desktop viewport, with monitoring and next actions clearly available.
- Counts, filters and view controls open meaningful content; they never trigger research merely by navigating.
- Partial coverage remains visible and explainable without dominating the page. Failed checks never count as changes.
- Vendor statements never become customer sentiment or fabricated business recommendations. Unconnected Reddit/Meta sources remain explicit.
- Saved website research is not presented as empty because customer evidence is absent.
- Every prior source link, verification caveat and date remains accessible.
- Loader submits once, updates every five seconds, resets on retry, restores drafts after failure and cleans up on completion.
- The app and dialogs fit 320px screens; keyboard focus, screen-reader status and reduced motion work.
- All current private workspaces survive the localhost replacement unchanged.

Deployment remains in the existing coordinated free-plan release window. This change does not modify shared authentication, billing, research providers or deployment schedules.

## Implemented and independently reviewed

The product, UX, UI and jobs-to-be-done reviews were followed by separate dashboard, supporting-screen and visual-system implementations. An independent product tester then inspected the assembled production build using a disposable copy of the supplied Zomato workspace.

The first review found undersized mobile controls/text, result views changing below the viewport, and setup actions landing above a closed form. All four were corrected. The independent recheck confirmed 44px mobile controls, keyboard focus and scroll to selected results, direct access to the market setup field, readable card text, filter recovery, source details and no horizontal overflow at 320, 390 and 1280px. No browser console or network errors were observed.

The loader has dedicated deferred-response tests for the exact five-second message transition, single submission, reduced motion, accessible announcements, long domains, draft preservation, retry reset and successful workspace selection. Monitoring copy is tested separately from competitor discovery.

Website observation counts remain separate from customer-evidence counts. The design does not add new ads or review collection capabilities.

## Final acceptance — December 19, 2026

- Production build, TypeScript, model-asset bundling, packaged session checks, server regressions and both offline evaluation commands passed.
- The final production runtime passed all 83 browser tests with no failures, skips or flaky retries. Nineteen focused discovery, loader and navigation tests also passed.
- Coverage included authentication and roles, setup, mobile layouts, keyboard and Axe checks, evidence CRUD/import recovery, decision approval/export, workspace isolation, route restoration and loader failure/retry behavior.
- Localhost port 3067 now serves the tested production build. All four private workspace snapshots matched exactly before and after the replacement; the same data directory and a private backup were retained.
- A background check of the supplied workspace confirmed the redesigned Overview, working metric navigation, visible competitors, source coverage and no console errors. No foreground browser operations were used.

The original live research matrix remains 18 pass / 2 partial / 4 review / 3 unverified. This release changes presentation and navigation, not provider coverage. Vercel publication remains in the existing December 20 free-plan release window, followed by hosted acceptance.
