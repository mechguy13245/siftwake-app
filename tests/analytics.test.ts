import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { CREDIT_PACKS_FOR_RECONCILIATION } from '../lib/payments/catalog'
import { GATEWAY_IDS, PLAN_KEYS } from '../lib/payments/types'

test('checkout analytics retain catalog offers and gateways and omit unknown identifiers', () => {
  const events: Record<string, string>[] = []
  const window = { addEventListener() {} } as {
    addEventListener(): void
    helionAnalytics(event: string, data: { offer: string; gateway: string }): void
  }
  runInNewContext(readFileSync('public/helion-analytics.js', 'utf8'), {
    window,
    history: {},
    crypto,
    URLSearchParams,
    navigator: {},
    location: new URL('https://app.siftwake.org/'),
    document: {
      currentScript: { dataset: { product: 'siftwake', surface: 'app', projectToken: 'phc_fixture' } },
      cookie: '',
      addEventListener() {},
    },
    fetch: async (_: string, init: RequestInit) => {
      const { event, properties } = JSON.parse(String(init.body))
      if (event === 'checkout opened') events.push(properties)
    },
  })
  for (const gateway of GATEWAY_IDS) {
    for (const offer of [...PLAN_KEYS, ...CREDIT_PACKS_FOR_RECONCILIATION.map((pack) => pack.id)]) {
      window.helionAnalytics('checkout opened', { offer, gateway })
      const sent = events.pop()!
      assert.equal(sent.offer, offer)
      assert.equal(sent.gateway, gateway)
      assert.equal(sent.purchase_type, offer.startsWith('credit-') ? 'credits' : 'subscription')
    }
  }
  window.helionAnalytics('checkout opened', { offer: 'credit-1234567', gateway: 'private' })
  const unknown = events.pop()!
  assert.equal(unknown.offer, undefined)
  assert.equal(unknown.gateway, undefined)
  assert.equal(unknown.purchase_type, undefined)
})
