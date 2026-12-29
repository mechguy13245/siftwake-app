# Payments

Start with the [shared payments engineering handoff](payments/README.md) for incident history, new gateway acceptance, and current release evidence. This page records app-specific setup.

The shared core supports [Razorpay U.S. and weighted routing](../lib/payments/README.md#razorpay-setup)
alongside Dodo Payments. Cashfree is excluded by the USD settlement policy.
The setup below covers Dodo Payments.

VidLash, Gateleaf and Siftwake share one payments core, `lib/payments`, which
is byte-for-byte identical in all three repositories (see
[its README](../lib/payments/README.md)). This page covers Siftwake's wiring.

## What customers buy

| Plan | Price |
| --- | ---: |
| Starter (`starter`) | $99 / month |
| Business (`business`) | $499 / month |
| Enterprise (`enterprise`) | $999 / month |

Prices are in **US dollars only**. Checkout sends `billing_currency: USD`,
turns off currency selection and discount codes, and every payment is read back
from Dodo and checked for USD and the exact plan amount before the plan turns
on. Tax may be added on top by Dodo as merchant of record. A paid plan is shown
in the studio; it does not yet unlock or limit any Siftwake feature.

## Flow

1. The studio's **Pricing** tab (`components/PricingCheckout.tsx`) calls
   `POST /api/billing/checkout { planId }` and sends the browser to Dodo's
   hosted checkout. The account owner subscribes: a Google account (its email
   is prefilled) or the studio owner. Invited reviewers and analysts cannot buy
   plans. The public `/pricing` page checks availability on the server, makes
   no browser API requests and links to the studio.
2. After paying, Dodo returns the customer to `/billing/return?checkout=<id>`.
   That page polls `GET /api/billing/checkout?id=`, which reads the payment
   back from Dodo and applies it without waiting for the webhook.
3. Dodo also calls `POST /api/billing/webhooks/dodo` (Standard Webhooks
   signature). Duplicates and retries are recorded once in `billing_events`.
4. **Manage billing** opens Dodo's customer portal (cancel, change card,
   invoices). Cancelling keeps the plan until the paid month ends. A full
   refund or a lost dispute ends that month.

Billing routes carry any refreshed Supabase account cookies back to the
browser, so reading the plan never breaks the sign-in session. Test-mode and
live-mode rows are kept apart; a test payment never shows as a live plan.

## Settings

| Variable | Notes |
| --- | --- |
| `DODO_PAYMENTS_API_KEY` | Secret. Test-mode key for the sandbox, live key for production. |
| `DODO_PAYMENTS_WEBHOOK_KEY` | Secret `whsec_…` of Siftwake's own webhook endpoint. |
| `DODO_PAYMENTS_ENVIRONMENT` | `test_mode` (default) or `live_mode`. |
| `DODO_PAYMENTS_PRODUCT_STARTER`, `_BUSINESS`, `_ENTERPRISE` | Siftwake's product IDs. |
| `DODO_PAYMENTS_BRAND_ID` | Siftwake's brand in the shared Dodo business. |
| `PAYMENT_GATEWAYS` | `dodo:100`. Later gateways are added with weights. |
| `BILLING_DATABASE_URL` | Secret. The `siftwake_billing` login in the shared Supabase database. Needed even when workspaces use private Blob storage. |

Local runs without `BILLING_DATABASE_URL` keep billing in memory (reset on
restart). Hosted runs without it keep checkout closed.

## Database (shared Supabase project)

Apply [supabase/billing.sql](../supabase/billing.sql) as the owner. It creates
the `siftwake` schema, the five billing tables and the `siftwake_billing` role
without a login. Then enable the billing login privately
(`ALTER ROLE siftwake_billing LOGIN PASSWORD '<private>'`). VidLash and
Gateleaf use the same tables in their own schemas, and no billing role can read
another app's schema.

## Dodo dashboard (one business, three brands)

1. Keep **Adaptive Currency off** and choose a **USD payout account**.
2. With the test-mode key in the environment, create Siftwake's brand,
   products and webhook, and write the settings to a private file:

   ```sh
   DODO_PAYMENTS_API_KEY=... node --import tsx lib/payments/cli/dodo-setup.ts \
     --app siftwake --brand Siftwake --site https://siftwake-app.vercel.app \
     --out ~/.config/siftwake/dodo-test.env
   ```

   Repeat with `DODO_PAYMENTS_ENVIRONMENT=live_mode` and the live key for
   production. Leave plan changes and discount codes off.

## Testing

- `npm test` includes the shared contract tests, the manifest check that keeps
  the folder identical, and `tests/billing.test.ts` (the migration on PGlite,
  a paid month recorded by `siftwake_billing`, no access for `anon` or
  `authenticated`).
- `tests/pricing.spec.ts` keeps the public page free of browser API requests.
- Local rehearsal without a sandbox key:

  ```sh
  node --import tsx lib/payments/cli/fake-dodo.ts --port 4790 --env-dir /tmp/dodo \
    --app siftwake=Siftwake=http://127.0.0.1:3047
  set -a; . /tmp/dodo/siftwake.env; set +a; HELION_DATA_DIR=/tmp/siftwake-billing npm run dev
  ```

  Pay with `4242 4242 4242 4242`; `4000 0000 0000 0002` is declined.

## Operations

Rejected payments (wrong currency or amount, overlapping subscription) are
acknowledged so Dodo stops retrying, logged as `[siftwake billing] Payment not
applied` and kept in `siftwake.billing_events` (`outcome LIKE 'rejected:%'`).
Refund those in the Dodo dashboard.
