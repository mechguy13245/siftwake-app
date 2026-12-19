import { z } from 'zod'
import { bearer, checked, checkPage, secret, tokenResponse, type Context } from './common'
import { SourceError } from './records'

const listing = z.object({
  data: z.object({
    after: z.string().nullish(),
    children: z
      .array(
        z.object({
          kind: z.literal('t3'),
          data: z.object({
            name: z.string().regex(/^t3_[a-z0-9]+$/),
            title: z.string(),
            selftext: z.string().nullish(),
            created_utc: z.number(),
            removed_by_category: z.string().nullish(),
            over_18: z.boolean().optional(),
          }),
        }),
      )
      .max(100),
  }),
})

export async function reddit(ctx: Context) {
  const { source, send } = ctx
  const ua = secret(source, 'USER_AGENT')
  const client = Buffer.from(secret(source, 'CLIENT_ID') + ':' + secret(source, 'CLIENT_SECRET')).toString(
    'base64',
  )
  const token = checked(
    tokenResponse,
    await send(new URL('https://www.reddit.com/api/v1/access_token'), {
      headers: { 'User-Agent': ua, Authorization: 'Basic ' + client },
      form: new URLSearchParams({ grant_type: 'client_credentials' }),
    }),
  )
  const headers = { ...bearer(token.access_token), 'User-Agent': ua }
  const retainedIds = new Set(ctx.existingIds)
  async function read(url: URL) {
    const { data } = checked(listing, await send(url, { headers }))
    for (const { data: post } of data.children) {
      if (
        post.removed_by_category ||
        post.over_18 ||
        /^\[(?:removed|deleted)\]$/i.test((post.selftext ?? '').trim()) ||
        /^\[(?:removed|deleted)\]$/i.test(post.title.trim())
      ) {
        ctx.remove(post.name)
        continue
      }
      // Search indexing can lag edits. Never let an older search hit replace
      // a retained post fetched directly this cycle. Withdrawals always win.
      if (url.pathname === '/search' && retainedIds.has(post.name)) continue
      const id = post.name.slice(3)
      ctx.add({
        product: source.product,
        kind: 'social',
        externalId: post.name,
        date: new Date(post.created_utc * 1000).toISOString(),
        text: [post.title, post.selftext].filter(Boolean).join('\n'),
        url: 'https://www.reddit.com/comments/' + id + '/',
      })
    }
    return data
  }

  // Re-fetch every retained fullname. Omitted posts are no longer eligible.
  const retained = ctx.existingIds.filter((id) => /^t3_[a-z0-9]+$/.test(id))
  for (let i = 0; i < retained.length; i += 100) {
    const ids = retained.slice(i, i + 100)
    const info = new URL('https://oauth.reddit.com/api/info?raw_json=1&limit=100')
    info.searchParams.set('id', ids.join(','))
    const seen = new Set((await read(info)).children.map((c) => c.data.name))
    for (const id of ids) if (!seen.has(id)) ctx.remove(id)
  }
  const url = new URL('https://oauth.reddit.com/search?sort=new&type=link&raw_json=1&limit=100&t=all')
  url.searchParams.set('q', secret(source, 'QUERY'))
  const since = Date.parse(ctx.cursor || ctx.started) - (ctx.cursor ? 2 : source.retentionDays) * 86_400_000
  for (let page = 1; ; page++) {
    checkPage(page)
    const { children, after } = await read(url)
    if (!after || children.some((c) => c.data.created_utc * 1000 < since)) break
    url.searchParams.set('after', after)
  }
  return ctx.started
}

const feedPage = z.strictObject({
  rows: z.array(z.record(z.string(), z.unknown())).max(200),
  deletedIds: z.array(z.string().regex(/^[a-zA-Z0-9_\-.:/+=]{1,256}$/)).max(500),
  next: z.string().min(1).max(2048).nullish(),
})

export async function licensed(ctx: Context) {
  const { source, send } = ctx
  const url = new URL(secret(source, 'URL'))
  const headers = bearer(secret(source, 'TOKEN'))
  const cutoff = Date.parse(ctx.started) - source.retentionDays * 86_400_000
  const since = ctx.cursor ? Math.max(cutoff, Date.parse(ctx.cursor) - 2 * 86_400_000) : cutoff
  url.searchParams.set('since', new Date(since).toISOString())
  url.searchParams.set('until', ctx.started)
  url.searchParams.set('limit', '200')
  for (let page = 1; ; page++) {
    checkPage(page)
    const { rows, deletedIds, next } = checked(feedPage, await send(url, { headers }))
    for (const id of deletedIds) ctx.remove(id)
    for (const row of rows) {
      // A supplier cannot upgrade hearsay into an observed first-party conversion.
      if (typeof row.kind === 'string' && row.kind.trim() === 'event')
        throw new SourceError('Third-party feeds may not supply first-party event counts.')
      ctx.add({ product: source.product, ...row })
    }
    if (!next) break
    url.searchParams.set('cursor', next)
  }
  return ctx.started
}
