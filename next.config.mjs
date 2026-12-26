const headers = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Content-Security-Policy',
    value:
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self' blob: data:; object-src 'none'; script-src 'self' https://checkout.razorpay.com 'unsafe-inline' " +
      (process.env.NODE_ENV === 'development' ? "'unsafe-eval'" : '') +
      "; frame-src 'self' https://api.razorpay.com; connect-src 'self' https://us.i.posthog.com https://api.razorpay.com https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'",
  },
]
export default {
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: [
    'onnxruntime-web',
    '@huggingface/tokenizers',
    '@electric-sql/pglite',
    'postgres',
    '@mastra/core',
    '@mastra/observability',
  ],
  outputFileTracingIncludes: { '/api/**': ['./model-assets/**'] },
  outputFileTracingExcludes: { '/*': ['./.data/**', './.env*', './test-results/**'] },
  async headers() {
    const followPublicLinks = [{ key: 'X-Robots-Tag', value: 'noindex, follow' }]
    return [
      { source: '/:path*', headers },
      { source: '/', headers: followPublicLinks },
      { source: '/:page(pricing|sample-brief|terms|privacy|refunds)', headers: followPublicLinks },
    ]
  },
}
