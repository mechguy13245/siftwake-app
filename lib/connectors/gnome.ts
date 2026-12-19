import { Parser } from 'htmlparser2'
import { SaxesParser } from 'saxes'
import { gnomeProduct } from '../gnome'
import type { Context } from './common'
import { SourceError, redact } from './records'

const host = 'https://discourse.gnome.org'
const excluded = new Set([
  'a',
  'aside',
  'blockquote',
  'code',
  'pre',
  'script',
  'style',
  'small',
  'table',
  'svg',
  'figure',
  'iframe',
])
const blocks = new Set(['p', 'br', 'li', 'hr', 'div', 'h1', 'h2', 'h3', 'h4'])

// Only the first post is present in a tag RSS item. Discard quotations, code,
// links, attachments and Discourse's participant counts before redaction.
function excerpt(html: string) {
  let text = ''
  let hidden = 0
  const parser = new Parser({
    onopentag(name) {
      if (hidden || excluded.has(name)) hidden++
      if (!hidden && blocks.has(name)) text += '\n'
    },
    onclosetag(name) {
      if (hidden) hidden--
      if (!hidden && blocks.has(name)) text += '\n'
    },
    ontext(chunk) {
      if (!hidden) text += chunk
    },
  })
  parser.end(html)
  return redact(text)
    .replace(/(?:\/(?:home|Users)\/|[a-z]:\\Users\\)[^\s/\\]+/gi, '[user path]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 650)
    .trim()
}

const invalid = () =>
  new SourceError('GNOME returned an unexpected topic feed. The previous snapshot was kept.')
type Item = Partial<Record<'guid' | 'description' | 'pubDate' | 'title' | 'link', string>>

function readFeed(xml: unknown, tag: string) {
  if (typeof xml !== 'string' || !xml.trim() || xml.length > 2_500_000) throw invalid()
  const fields = new Set(['guid', 'description', 'pubDate', 'title', 'link'])
  const rss = new SaxesParser()
  let channel = ''
  const items: Item[] = []
  let item: Item | undefined
  const path: string[] = []
  let field: keyof Item | undefined
  function append(value: string) {
    if (field && item) item[field] += value
    else if (path.length === 3 && path[2] === 'link') channel += value
  }
  rss.on('doctype', () => {
    throw invalid()
  })
  rss.on('opentag', ({ name }) => {
    path.push(name)
    if (path.length > 8 || path[0] !== 'rss' || (path.length === 2 && name !== 'channel') || field)
      throw invalid()
    if (path.length === 3 && name === 'item') {
      if (items.length >= 30) throw invalid()
      item = {}
    }
    if (path.length === 4 && item && fields.has(name)) {
      field = name as keyof Item
      if (item[field] !== undefined) throw invalid()
      item[field] = ''
    }
  })
  rss.on('text', append)
  rss.on('cdata', append)
  rss.on('closetag', () => {
    if (path.length === 4) field = undefined
    if (path.length === 3 && item) {
      items.push(item)
      item = undefined
    }
    path.pop()
  })
  try {
    rss.write(xml).close()
  } catch {
    throw invalid()
  }
  const prefix = host + '/tag/' + tag + '/'
  if (
    !channel.trim().startsWith(prefix) ||
    !/^\d+$/.test(channel.trim().slice(prefix.length)) ||
    !items.length
  )
    throw invalid()
  return items
}

export async function gnome(ctx: Context) {
  const target = gnomeProduct(ctx.source.product)
  if (!target || ctx.source.configKey !== target.key) throw new SourceError('Unsupported GNOME feed.')
  const body = await ctx.send(new URL(host + '/tag/' + target.tag + '.rss'), {
    format: 'rss',
    headers: { Accept: 'application/rss+xml', 'User-Agent': 'Siftwake/1.0 (+https://siftwake.vercel.app/)' },
  })
  const seen = new Set<string>()
  for (const item of readFeed(body, target.tag)) {
    const id = /^discourse\.gnome\.org-topic-([1-9]\d{0,12})$/.exec(item.guid?.trim() ?? '')?.[1]
    const link = item.link?.trim() || ''
    const date = Date.parse(item.pubDate ?? '')
    const title = redact(item.title ?? '').replace(/\s+/g, ' ')
    if (
      !id ||
      !link.startsWith(host + '/t/') ||
      link.split('/').at(-1) !== id ||
      !title ||
      !item.description?.trim() ||
      !Number.isFinite(date) ||
      date > Date.parse(ctx.started) + 300000
    )
      throw invalid()
    const externalId = 'gnome:' + id
    if (seen.has(externalId)) throw invalid()
    seen.add(externalId)
    const body = excerpt(item.description)
    if (/^\[(?:deleted|removed)\]$/i.test(title) || /^\[(?:deleted|removed)\]$/i.test(body)) {
      seen.delete(externalId)
      continue
    }
    ctx.add({
      kind: 'social',
      product: ctx.source.product,
      externalId,
      date: new Date(date).toISOString(),
      text: [title.slice(0, 240), body].filter(Boolean).join('\n'),
      url: host + '/t/' + id,
    })
  }
  // This is a rolling sample, not a history. Reconcile only after validating the
  // entire snapshot. Dropped topics leave the studio even if not yet expired.
  if (ctx.hasErrors()) throw invalid()
  for (const id of ctx.existingIds) if (!seen.has(id)) ctx.remove(id)
  return ctx.started
}
