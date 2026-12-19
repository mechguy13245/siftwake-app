// Siftwake billing on a disposable in-process PostgreSQL (PGlite): applies the
// real migration, runs a paid month through the shared payments core against
// the local Dodo stand-in, and checks that only siftwake_billing can reach
// billing rows. No network or credentials.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { DodoGateway, type DodoConfig } from '../lib/payments/dodo'
import { billingTablesSql, PostgresBillingStore } from '../lib/payments/postgres-store'
import { BillingService } from '../lib/payments/service'
import { pgliteClient } from '../lib/payments/sql-clients'
import { startFakeDodo, type FakeDodo } from '../lib/payments/testing/fake-dodo'
import { plans as displayed } from '../lib/plans'
import { SIFTWAKE_PLANS } from '../lib/server/billing'

const db = new PGlite()
let fake: FakeDodo
let service: BillingService

before(async () => {
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;')
  const billing = await readFile('supabase/billing.sql', 'utf8')
  await db.exec(billing)
  await db.exec(billing)
  fake = await startFakeDodo()
  const products = Object.fromEntries(
    SIFTWAKE_PLANS.map((plan) => [
      plan.key,
      fake.addProduct({ name: `Siftwake ${plan.name}`, priceCents: plan.priceCents }).product_id,
    ]),
  ) as DodoConfig['products']
  service = new BillingService({
    app: 'siftwake',
    plans: SIFTWAKE_PLANS,
    store: new PostgresBillingStore(pgliteClient(db), 'siftwake'),
    gateways: [
      new DodoGateway({
        apiKey: fake.apiKey,
        webhookKey: fake.addWebhook('http://127.0.0.1:9/unused').secret,
        environment: 'test_mode',
        products,
        brandId: null,
        baseUrl: fake.url,
      }),
    ],
  })
})

after(async () => {
  await fake?.close()
  await db.close()
})

test('the pricing page shows the shared USD catalog', () => {
  assert.deepEqual(
    displayed.map((plan) => [plan.name, plan.priceCents]),
    SIFTWAKE_PLANS.map((plan) => [plan.name, plan.priceCents]),
  )
  assert.deepEqual(
    SIFTWAKE_PLANS.map((plan) => plan.priceCents),
    [9_900, 49_900, 99_900],
  )
})

test('the migration ships the generated shared billing tables', async () => {
  const sql = await readFile('supabase/billing.sql', 'utf8')
  assert.ok(sql.includes(billingTablesSql('siftwake', 'siftwake_billing')), 'regenerate supabase/billing.sql')
})

test('a paid month is recorded by the billing role and confirmed on return', async () => {
  await db.exec('SET ROLE siftwake_billing')
  try {
    const account = '6f0c4d2e-8f7a-4b8e-9d55-1f9c2b7e3a10'
    const started = await service.startCheckout({
      user: { id: account, email: 'founder@example.com' },
      planId: 'enterprise',
      returnUrl: (id) => `https://siftwake.example/billing/return?checkout=${id}`,
      cancelUrl: 'https://siftwake.example/pricing',
    })
    const request = fake.requests.find((item) => item.path === '/checkouts')
    assert.deepEqual((request?.body as { customer?: unknown }).customer, { email: 'founder@example.com' })
    await fake.pay(new URL(started.url).pathname.split('/').pop()!)
    const outcome = await service.confirmCheckout(account, started.checkoutId)
    assert.equal(outcome.status, 'paid')
    assert.equal(outcome.planName, 'Enterprise')
    assert.equal((await service.status(account)).current?.planId, 'enterprise')
  } finally {
    await db.exec('RESET ROLE')
  }
})

test('the API roles cannot read billing rows', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`)
    try {
      await assert.rejects(db.query('SELECT * FROM siftwake.billing_periods'), /permission denied/)
    } finally {
      await db.exec('RESET ROLE')
    }
  }
})
