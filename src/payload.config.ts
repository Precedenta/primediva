import { postgresAdapter } from '@payloadcms/db-postgres'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { ru } from '@payloadcms/translations/languages/ru'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { Articles } from './collections/Articles'
import { Brands } from './collections/Brands'
import { Issues } from './collections/Issues'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { People } from './collections/People'
import { Rubrics } from './collections/Rubrics'
import { Users } from './collections/Users'
import { Footer, Navigation, SiteSettings } from './globals'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'
const SITE_NAME = 'PRIME DIVA'

export default buildConfig({
  serverURL,
  secret: process.env.PAYLOAD_SECRET || '',
  admin: {
    user: Users.slug,
    meta: { titleSuffix: ` - ${SITE_NAME}` },
    importMap: { baseDir: path.resolve(dirname) },
  },
  i18n: {
    supportedLanguages: { ru },
    fallbackLanguage: 'ru',
  },
  collections: [Articles, Issues, Rubrics, People, Brands, Pages, Media, Users],
  globals: [SiteSettings, Navigation, Footer],
  editor: lexicalEditor(),
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URI || '' },
    // Схема меняется только миграциями (src/migrations), в том числе
    // при разработке: никаких автоматических правок базы.
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  sharp,
  upload: {
    limits: { fileSize: 25_000_000 }, // 25 МБ на файл
  },
  // REST API нужен админке; GraphQL сайт не использует - выключен.
  graphQL: { disable: true },
  // Не отправлять анонимную статистику разработчикам Payload.
  telemetry: false,
  cors: [serverURL],
  csrf: [serverURL],
  jobs: {
    // Отложенная публикация: задачи проверяются раз в минуту.
    autoRun: [{ cron: '* * * * *', queue: 'default', limit: 10 }],
    shouldAutoRun: () =>
      process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build',
  },
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  plugins: [
    seoPlugin({
      collections: ['articles', 'pages'],
      uploadsCollection: 'media',
      tabbedUI: true,
      generateTitle: ({ doc }) => (doc?.title ? `${doc.title} - ${SITE_NAME}` : SITE_NAME),
      generateDescription: ({ doc }) => doc?.lead || doc?.subtitle || '',
    }),
  ],
})
