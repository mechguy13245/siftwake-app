# Siftwake

[Open the hosted studio](https://siftwake-app.vercel.app) · Sign-in required. This public repository contains the application and fictional examples. Research records and credentials are kept separately.

[Explore the interactive brief](https://siftwake.vercel.app/#brief) · [Landing page repository](https://github.com/mechguy13245/siftwake-landing)

A private competitor research workspace for app studios. Enter a product website to identify its category, discover relevant competitors through live web search, and monitor their public websites for changes. Optional customer evidence can support a decision and follow it through a shipped experiment and its outcome.

## Planned subscriptions

Starter **$99/month**, Business **$499/month** and Enterprise **$999/month**, in USD. The public `/pricing` page and the studio's Pricing view share one catalogue in `components/Pricing.tsx`; keep the separate landing page's `#pricing` section aligned. Checkout is unavailable. When account authentication is configured, Google sign-up creates a private workspace independently of these displayed plans. Plan-specific allowances will be published before checkout opens.

## Run locally

Use Node 22.x (22.16 or later on that line) and npm on macOS or Linux. From this directory run the following on a new checkout.

```sh
npm ci
npm run build
npm start
```

Open [Siftwake](http://127.0.0.1:3047). On an installed build, just run `npm start`. For development use `npm run dev`. Only run one instance per local database. Set `SIFTWAKE_ANTHROPIC_API_KEY` in an ignored `.env.local` for live website discovery. Daily website comparisons need no model call. The separate evidence-classification workflow runs MiniLM locally on the server; the first build downloads its verified files. Owners can inspect that workflow's trace history in Settings. Optional Mastra export is limited to aggregate diagnostics.

The default is for one trusted user on this computer. Anyone who can use the local server can open it as owner. On a shared computer set a high-entropy `HELION_OWNER_KEY` in an untracked `.env.local` and restart before importing private research. Sign-out alone cannot lock an automatic local owner session. Do not forward the local port.

## Try the studio

Hosted account users choose **Continue with Google**, using their Gmail or other Google account. New accounts start with an empty private workspace and enter their website to research competitors. No country is guessed or required for website research. To import optional customer evidence, first set a market and research question in Customer evidence. Existing studio and reviewer access keys remain available under **Use a studio access key**. Account users cannot browse the original studio's research or another account's portfolio. The following fictional examples and initial VidLash workspace apply to the local or original access-key studio.

1. **Inspect the example.** The VidLash sample opens on a first visit. Returning users can resume their last accessible workspace. Inspect the evidence, positive experiences and trend denominators. Every record in a sample workspace is fictional, including comments attributed to named competing products.
2. **Compare substitutes.** Open Competitors, select Friction only and click a count. Open the practice release under Product changes to see why incomplete coverage blocks an inference about the change.
3. **Test a decision.** Choose a test, interview, monitoring plan, hold or dismissal. Launch dates set seven- and thirty-day test reviews. Interviews and monitoring use check-ins. Review the brief again after a decision or result changes. Export includes every finding with selected evidence and requires download permission for every retained source.
4. **Start real research.** Choose a private workspace or create one from the workspace switcher. Enter your product website and select **Research competitors**. Siftwake reads the public page, runs a bounded live search, cites relevant competitors and saves the first website baseline. Daily checks compare public product and pricing pages, with dated before/after text when they change. **Find competitors again** refreshes the landscape; **Check for changes** rereads the saved pages. Monitoring can be paused.
5. **Collect evidence.** Add authorized notes or import a UTF-8 CSV in Customer evidence. Record observed events with counts and keep reported actions separate. New private projects start with a 90-day manual retention policy and exports disabled. Change the agreement in Sources to match the actual rights before use.
6. **Check source coverage.** Website claims are not customer reviews or proof of better outcomes. Automated Reddit collection requires a configured approved feed; Meta ad collection and Google Maps collection are not connected. Ad Library and Reddit search links are navigation aids, not imported evidence. The [source setup guide](docs/sources.md) covers owned Apple and Google Play reviews, approved Reddit posts, contracted HTTPS feeds and public GNOME Discourse topics. Adding a competitor URL to the research focus alone does not start monitoring; run website research first.
7. **Review as a studio.** The owner sees separate private and fictional portfolio groups. Settings issues analyst and reviewer keys scoped to one workspace. Keys expire in 30 days and sessions in 12 hours. Revoking a key blocks its existing sessions on the next request. There is no automated external delivery.

## Schedule, storage and limits

While the local server is running it checks for work after startup and every 15 minutes. Website comparisons run about daily. Eligible feeds run about daily, with a six-hour retry interval after a failed run. Each workspace checks up to four due feeds per pass, or two when a website comparison also runs. Monday drafts start at 06:00 UTC on a running server. Expiration is also checked on access. If this computer is off, local scheduled work stops. Refresh an open page to see later changes.

Website research checks at most five competitors and ten public pages, respects robots and restricted access, and keeps page baselines server-side. Failed reads preserve the previous baseline and never become removal alerts. Changes are text differences to review, not verified improvements. Change history is limited to 50 entries within 90 days. Each owner can run up to ten discovery searches per rolling day, with three per workspace and five minutes between searches; failed attempts count. Manual website checks have a one-minute cooldown. Daily comparisons do not repeat paid AI searches. These operational limits are independent of the displayed, unpurchasable subscription plans.

Local PGlite stores encrypted workspace payloads under `.data/pg`. The separate key file `.data/storage.key` is required for recovery. Membership metadata, lease rows and workspace IDs are outside the encrypted payload. Use disk protection and restrict device access. Keep any permitted backup and its key secure. Stop the app before copying local storage, restore both parts to an isolated path, and reconcile expirations and withdrawals before use. A copy of an exported brief cannot be recalled by this app.

This build targets supervised internal use. Each workspace retains up to 1,500 records and 20 external feeds. CSV batches allow up to 500 rows and 3 MB. The app loads each workspace as a unit and recomputes the draft on changes. Load-test real volumes and response sizes before multi-client hosting. Model support is strongest for English. Results are hypotheses for a reviewer.

## Hosted configuration

The Vercel project uses the Next.js preset, Node 22.x, `npm ci` and `npm run build`. The local start script is loopback-only. Leave `HELION_LOCAL` unset on hosts. Production secrets belong only to the production deployment. See [.env.example](.env.example) for variable names.

1. Set `HELION_ORIGIN` to the canonical HTTPS origin without a trailing slash. Generate an independent high-entropy owner access key of at least 32 characters as `HELION_OWNER_KEY` and a stable 32-byte base64 encryption key as `HELION_DATA_KEY`. For the latter, use `openssl rand -base64 32`. Securely back up the data key separately. Replacing it without migrating the data will make the existing records unreadable.
2. For a small Vercel workspace, connect a **private** Blob store to production only, set `HELION_STORAGE=blob` and use the provisioned `BLOB_READ_WRITE_TOKEN`. Leave `HELION_DATABASE_URL` unset. The encrypted document contains workspaces, membership metadata and leases. Fresh reads bypass the cache and writes check the previous ETag. This approach reads the whole portfolio per operation. For larger deployments choose a restricted Postgres connection with verified TLS using `HELION_DATABASE_URL` instead and leave `HELION_STORAGE` unset. Storage modes are independent and do not migrate or import data from one another.
3. The hosted studio uses Inngest. To switch to daily Vercel maintenance, add a cron entry for `/api/maintenance` with schedule `0 6 * * *` to [vercel.json](vercel.json) and set `HELION_SCHEDULER=vercel` and an independent random `CRON_SECRET` of at least 32 characters. That schedule targets 06:00 UTC daily. Monday runs can draft briefs. The deployment processes up to four due feeds per workspace per run, with remaining feeds and failed checks eligible on later runs. Use a faster scheduler when deletion deadlines or volumes require one.
4. For the hourly Inngest configuration (minute 7 UTC) set `HELION_SCHEDULER=inngest`, leave `INNGEST_DEV` unset, supply signing and event keys and register `/api/inngest`. Remove the Vercel cron entry if switching to Inngest. Each scheduler handler is disabled outside its selected mode.
5. To enable Google accounts set `SIFTWAKE_AUTH_ENABLED=1`, `SIFTWAKE_SUPABASE_URL` and the server-side `SIFTWAKE_SUPABASE_PUBLISHABLE_KEY`. Enable the Google provider. Register the exact HTTPS callback `/auth/callback` under `SIFTWAKE_AUTH_ORIGIN` (or `HELION_ORIGIN` when unset), preserving other applications' redirects if sharing Auth. The separate auth origin keeps sign-in on the current app domain during a domain migration. Google sign-in requires no application email sender. Email/password forms and endpoints remain disabled by default. An optional future email rollout requires production SMTP, email confirmation, exact callbacks `/auth/confirm` and `/auth/recovery`, and `SIFTWAKE_EMAIL_AUTH_ENABLED=1`; open confirmation/recovery links in the browser that requested them.

Account sessions use Siftwake-specific, host-only HttpOnly cookies and verified provider identities on each studio request. Sign-out uses the provider's local-session scope so it does not sign the user out of other products. Workspace ownership is stored inside the existing encrypted workspace payload; no shared public profile table or trigger is used. Maintenance can still process all workspaces through its separately authenticated server endpoints. Keep the existing owner and storage keys stable during this rollout.

For production research verify rate limits, response sizes, backup recovery, deletion deadlines and actual feed agreements in isolation. A verified application deployment does not confirm rights or connectivity to any data supplier.

## Engineering and research

- [Website research behavior, coverage and release acceptance](docs/website-research.md)
- [Step-by-step implementation and launch plan](docs/build-plan.md)
- [API and permissions](docs/api.md)
- [Runtime evaluations, Mastra traces, Supabase and Inngest](docs/observability.md)
- [Model evaluation and study protocol](docs/evaluation.md)
- [Checks and remaining acceptance work](docs/verification.md)

For local verification first run `npx playwright install chromium` if needed, then `npm run verify`. Tests use isolated databases. A clean build includes the five verified model assets. The checks exercise real local inference and simulated provider responses.

## Identity and sources

See the [Siftwake identity guide](docs/brand.md) and [provider access checklist](docs/data-access.md). The optional server-side `STUDIO_WEB_ORIGIN` lets a second HTTPS app address accept same-origin requests while the original integration address remains available for scheduled callbacks. Keep existing database names, storage keys, session labels and registered job IDs stable during a name change.
