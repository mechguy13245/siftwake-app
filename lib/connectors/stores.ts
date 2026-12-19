import { importPKCS8, SignJWT } from 'jose'
import { z } from 'zod'
import type { Source } from '../types'
import { SourceError } from './records'
import { bearer, checked, checkPage, secret, tokenResponse, type Context } from './common'

async function sign(source: Source, jwt: SignJWT, algorithm: 'RS256' | 'ES256') {
  const key = secret(source, 'PRIVATE_KEY').replaceAll('\\n', '\n')
  return jwt
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(await importPKCS8(key, algorithm))
}

const applePage = z.object({
  data: z
    .array(
      z.object({
        id: z.string(),
        attributes: z.object({
          rating: z.number(),
          title: z.string().nullish(),
          body: z.string().nullish(),
          createdDate: z.string(),
          territory: z.string().nullish(),
        }),
      }),
    )
    .max(200),
  links: z.object({ next: z.string().nullish() }).optional(),
  meta: z
    .object({ paging: z.object({ total: z.number().int().nonnegative().optional() }).optional() })
    .optional(),
})
// The API uses Apple territory codes. Keep unmapped values as supplied.
const territories: Record<string, string> = {
  USA: 'US',
  GBR: 'GB',
  CAN: 'CA',
  AUS: 'AU',
  IND: 'IN',
  NZL: 'NZ',
  IRL: 'IE',
  SGP: 'SG',
  ZAF: 'ZA',
  FRA: 'FR',
  DEU: 'DE',
  JPN: 'JP',
  KOR: 'KR',
  ESP: 'ES',
  NLD: 'NL',
  ITA: 'IT',
  BRA: 'BR',
  MEX: 'MX',
  CHN: 'CN',
}

export async function apple(ctx: Context) {
  const { source, send } = ctx
  const jwt = new SignJWT()
    .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: secret(source, 'KEY_ID') })
    .setIssuer(secret(source, 'ISSUER_ID'))
    .setAudience('appstoreconnect-v1')
  const headers = bearer(await sign(source, jwt, 'ES256'))
  const start = new URL(
    'https://api.appstoreconnect.apple.com/v1/apps/' + secret(source, 'APP_ID') + '/customerReviews',
  )
  start.searchParams.set('sort', '-createdDate')
  start.searchParams.set('limit', '200')
  start.searchParams.set('fields[customerReviews]', 'rating,title,body,createdDate,territory')
  const cutoff = Date.parse(ctx.started) - source.retentionDays * 86_400_000
  const seen = new Set<string>()
  let url = start
  let previous = Infinity
  let expected: number | undefined
  for (let page = 1; ; page++) {
    checkPage(page)
    // Never forward an authorization header to a URL selected by an upstream payload.
    if (url.origin !== start.origin || url.pathname !== start.pathname || url.username || url.password)
      throw new SourceError('Unexpected Apple pagination URL.')
    const { data, links, meta } = checked(applePage, await send(url, { headers }))
    expected ??= meta?.paging?.total
    for (const { id, attributes: a } of data) {
      const when = Date.parse(a.createdDate)
      if (!Number.isFinite(when) || when > previous || seen.has(id))
        throw new SourceError('Apple review pages changed during collection. Retry the scan.')
      previous = when
      seen.add(id)
      ctx.add({
        kind: 'review',
        product: source.product,
        externalId: id,
        rating: a.rating,
        date: a.createdDate,
        text: [a.title, a.body].filter(Boolean).join('\n'),
        country: a.territory ? (territories[a.territory] ?? a.territory) : undefined,
      })
    }
    if (previous < cutoff) break
    if (!links?.next) {
      if (expected !== undefined && seen.size < expected)
        throw new SourceError('Apple returned an incomplete review window. Retry the scan.')
      break
    }
    url = new URL(links.next, start)
  }
  // Reread the full retained window to capture edits and disappearing reviews.
  if (!ctx.hasErrors()) for (const id of ctx.existingIds) if (!seen.has(id)) ctx.remove(id)
  return ctx.started
}

const playPage = z
  .object({
    reviews: z
      .array(
        z.object({
          reviewId: z.string(),
          comments: z.array(
            z.object({
              userComment: z
                .object({
                  text: z.string().optional(),
                  originalText: z.string().optional(),
                  starRating: z.number(),
                  reviewerLanguage: z.string().optional(),
                  appVersionName: z.string().optional(),
                  lastModified: z.object({ seconds: z.union([z.string(), z.number()]) }),
                })
                .optional(),
            }),
          ),
        }),
      )
      .max(100)
      .optional(),
    tokenPagination: z.object({ nextPageToken: z.string().optional() }).optional(),
    pageInfo: z.object({}).optional(),
  })
  .refine((p) => p.reviews || p.pageInfo || p.tokenPagination)

export async function play(ctx: Context) {
  const { source, send } = ctx
  const oauth = new URL('https://oauth2.googleapis.com/token')
  const jwt = new SignJWT({ scope: 'https://www.googleapis.com/auth/androidpublisher' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setAudience(oauth.href)
    .setIssuer(secret(source, 'CLIENT_EMAIL'))
  const assertion = await sign(source, jwt, 'RS256')
  const form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  const headers = bearer(checked(tokenResponse, await send(oauth, { form })).access_token)
  const app = secret(source, 'PACKAGE')
  const url = new URL(
    'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' +
      app +
      '/reviews?maxResults=100',
  )
  // The API only includes the latest week. Reread all pages for edits and retries.
  for (let page = 1; ; page++) {
    checkPage(page)
    const { reviews, tokenPagination } = checked(playPage, await send(url, { headers }))
    for (const { reviewId, comments } of reviews ?? []) {
      const user = comments.find((c) => c.userComment)?.userComment
      if (!user?.text?.trim() && !user?.originalText?.trim()) {
        ctx.remove(reviewId)
        continue
      }
      const date = new Date(Number(user.lastModified.seconds) * 1000).toISOString()
      ctx.add({
        kind: 'review',
        product: source.product,
        externalId: reviewId,
        date,
        rating: user.starRating,
        language: user.reviewerLanguage?.replaceAll('_', '-'),
        version: user.appVersionName,
        text: user.originalText || user.text,
        url: 'https://play.google.com/store/apps/details?' + new URLSearchParams({ id: app, reviewId }),
      })
    }
    if (!tokenPagination?.nextPageToken) break
    url.searchParams.set('token', tokenPagination.nextPageToken)
  }
  return ctx.started
}
