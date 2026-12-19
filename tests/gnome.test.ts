import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scan, configured } from '../lib/collect'
import { createTransport } from '../lib/connectors/http'
import { gnomePolicy } from '../lib/gnome'
import type { Source } from '../lib/types'
import { blank, date, vidlash } from '../lib/server/example'
import { approvedConfig, ingest } from '../lib/server/research'
import { exportBlockers } from '../lib/brief'

const source: Source = {
  provider: 'gnome',
  configKey: 'GNOME_GIMP',
  product: 'GIMP',
  id: 'one',
  name: 'Topics',
  enabled: true,
  complete: false,
  exportAllowed: false,
  retentionDays: 180,
  policy: gnomePolicy,
  expires: date(5),
}
const host = 'https://discourse.gnome.org'
function item(id: number, text = 'Export fails after cropping.', age = 1) {
  const time = new Date(Date.now() - age * 86400000).toUTCString()
  return (
    '<item><title>Image &amp; edit</title><dc:creator>privateHandle</dc:creator><description><![CDATA[<p>' +
    text +
    '</p><p><small>2 posts - 2 participants</small></p><a href="https://invalid.test/">Read full topic</a>]]></description><link>' +
    host +
    '/t/example/' +
    id +
    '</link><guid isPermaLink="false">discourse.gnome.org-topic-' +
    id +
    '</guid><pubDate>' +
    time +
    '</pubDate></item>'
  )
}
function feed(items: string) {
  return (
    '<?xml version="1.0"?><rss version="2.0"><channel><link>' +
    host +
    '/tag/gimp/194</link>' +
    items +
    '</channel></rss>'
  )
}
test('public RSS is fixed to its watchlisted product, private workspace and non-exportable rules', async () => {
  const w = blank('pilot', vidlash())
  assert(!approvedConfig(w, source))
  w.product.competitors.push({ name: 'GIMP', job: 'Edit photos' })
  assert(approvedConfig(w, source))
  assert(!approvedConfig({ ...w, demo: true }, source))
  for (const override of [
    { configKey: 'GNOME_SHOTWELL' },
    { product: 'Shotwell' },
    { product: 'https://invalid.test' },
    { complete: true },
    { exportAllowed: true },
    { retentionDays: 181 },
    { policy: 'Other' },
  ]) {
    assert(!configured({ ...source, ...override }))
    await assert.rejects(
      scan({ ...source, ...override }, undefined, [], async () => assert.fail('network')),
      /missing or invalid/,
    )
  }
})
test('rerunning the public feed updates an edit once, removes old topics, and filters markup, links, quoted text and identifiers', async () => {
  const w = blank('pilot', { ...vidlash(), name: 'GIMP' })
  w.sources.push(source)
  const t1 = item(
    10,
    '<blockquote>Other author</blockquote><pre>personal log</pre>Fail &amp; retry <img src="track"> @user test@example.org /Users/realname/file',
  )
  const t2 = item(20)
  let page = feed(t1 + t2 + item(30, 'Expired', 182))
  const transport = createTransport(async (url, opts) => {
    assert.equal(url.href, host + '/tag/gimp.rss')
    assert.equal(opts.format, 'rss')
    assert(!opts.headers?.Authorization && !opts.form)
    return { body: page, status: 200 }
  })
  async function sync() {
    const batch = await scan(
      source,
      w.cursors.one,
      w.evidence.map((r) => r.externalId!),
      transport,
    )
    assert.equal(batch.errors.length, 0)
    assert(batch.cursor)
    w.cursors.one = batch.cursor
    return ingest(w, source, batch.rows, [], batch.deletedIds)
  }
  assert.equal((await sync()).accepted, 2)
  const first = w.evidence.find((e) => e.externalId === 'gnome:10')!
  assert.equal(first.url, host + '/t/10')
  assert.equal(first.kind, 'social')
  assert(!first.country && !first.language && !first.rating)
  assert.match(first.text, /Fail & retry/)
  assert.doesNotMatch(
    first.text,
    /realname|example\.org|Other author|personal log|Read full topic|<img|privateHandle|participants|@user/,
  )
  assert.equal((await sync()).duplicates, 2)
  assert.equal(exportBlockers(w, date())[0].id, source.id)
  page = feed(item(10, 'Revised finding.'))
  const result = await sync()
  assert.equal(result.updated, 1)
  assert.equal(result.deleted, 1)
  assert.equal(w.evidence.length, 1)
  assert.equal(w.evidence[0].id, first.id)
  assert.equal(w.evidence[0].revision, 2)
  assert.equal((await sync()).duplicates, 1)
})
test('a malformed, empty or mismatched RSS snapshot never withdraws existing topics', async () => {
  const xml = feed(item(1))
  for (const bad of [
    feed(''),
    xml.slice(0, -10),
    xml.replace('tag/gimp', 'tag/shotwell'),
    feed(item(1) + item(1)),
    feed(item(1, 'text', -2)),
    xml.replace('/example/1', '/example/2'),
    xml.replace('<rss', '<!DOCTYPE rss><rss'),
    '<html>Not a feed</html>',
  ]) {
    await assert.rejects(
      scan(source, undefined, ['gnome:199'], async () => bad),
      /unexpected topic feed/,
    )
  }
})
