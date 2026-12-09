import type { MetadataRoute } from 'next'

// robots.txt. Пока сайт наполняется, он закрыт от поисковиков:
// на сервере в .env стоит SITE_NOINDEX=true. Тогда же на всех страницах
// есть <meta name="robots" content="noindex, nofollow"> (см. layout).
// Как открыть сайт роботам - infra/README.md, «Поисковики».
export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  if (process.env.SITE_NOINDEX === 'true') {
    return { rules: { userAgent: '*', disallow: '/' } }
  }
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/search'] },
  }
}
