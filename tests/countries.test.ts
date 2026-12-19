import test from 'node:test'
import assert from 'node:assert/strict'
import { countries, countryCode, countryName } from '../lib/countries'
test('country selection accepts names or codes without truncating unknown markets', () => {
  assert.equal(countries.length, 249)
  for (const { code, name } of countries) {
    assert.equal(countryCode(' ' + name.toLowerCase() + ' '), code)
    assert.equal(countryCode(code), code)
    assert.equal(countryName(code), name)
  }
  assert.equal(countryCode('United States'), 'US')
  assert.equal(countryCode('United Kingdom'), 'GB')
  assert.equal(countryCode('in'), 'IN')
  for (const bad of ['UN', 'United', 'ZZ', 'EU', 'Usland', '1A', '']) assert.equal(countryCode(bad), '')
})
