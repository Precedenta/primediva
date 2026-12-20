// Фото из чата: загрузка (файл, прикреплённый в ChatGPT, или ссылка) и
// точка фокуса. Права на фото проверяет редакция (решение владельца,
// декабрь 2026): чат записывает источник и автора, но публикацию не держит.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { MEDIA_DIR } from '@/collections/Media'
import type { Media } from '@/payload-types'

import { rateLimited } from '../rateLimit'
import { adminUrl, run, type ToolContext } from '../refs'
import {
  downloadPhoto,
  ensureDiskSpace,
  inspectPhoto,
  PHOTO_LIMITS,
  PhotoError,
  photoFileName,
} from '../photos'

const photoFields = {
  alt: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe('Что на фото, коротко, для незрячих: «Анна Иванова на показе Dior». Обязательно.'),
  caption: z.string().trim().max(500).optional().describe('Подпись под фото, если нужна'),
  photographer: z
    .string()
    .trim()
    .max(200)
    .optional()
    .describe('Автор съёмки или агентство. Только если известно - не придумывать.'),
  source: z
    .string()
    .trim()
    .max(500)
    .optional()
    .describe('Откуда фото: «съёмка редакции», пресс-служба, сайт бренда, ссылка на страницу'),
}

// Файл, который ChatGPT передаёт инструменту (Apps SDK, openai/fileParams):
// временная ссылка на скачивание и id файла.
const chatFile = z
  .object({
    download_url: z.string(),
    file_id: z.string(),
    mime_type: z.string().optional(),
    file_name: z.string().optional(),
  })
  .describe('Фото, прикреплённое к сообщению')

type PhotoFields = {
  alt: string
  caption?: string
  photographer?: string
  source?: string
}

function photoForChat(ctx: ToolContext, doc: Media) {
  return {
    id: doc.id,
    alt: doc.alt,
    caption: doc.caption ?? null,
    photographer: doc.photographer ?? null,
    source: doc.source ?? null,
    width: doc.width,
    height: doc.height,
    url: doc.url ? new URL(doc.url, ctx.origin).toString() : null,
    admin: adminUrl(ctx, 'media', doc.id),
  }
}

async function savePhoto(
  ctx: ToolContext,
  download: () => Promise<{ data: Buffer; url: string }>,
  fields: PhotoFields,
  names: (string | null | undefined)[],
  defaultSource: string | null,
) {
  if (rateLimited(`photo:${ctx.user.id}`, PHOTO_LIMITS.perHour, 60 * 60))
    throw new PhotoError(
      `За час можно загрузить из чата не больше ${PHOTO_LIMITS.perHour} фото. Остальные - позже или в админке.`,
    )
  await ensureDiskSpace(MEDIA_DIR)
  const { data, url } = await download()
  const info = await inspectPhoto(data)
  const name = photoFileName(info.ext, ...names, new URL(url).pathname, fields.alt)
  const doc = (await ctx.payload.create({
    collection: 'media',
    data: {
      alt: fields.alt,
      caption: fields.caption || null,
      photographer: fields.photographer || null,
      source: fields.source || defaultSource,
    },
    file: { data, mimetype: info.mimetype, name, size: data.length },
    user: ctx.user,
    overrideAccess: false,
  })) as Media
  return {
    message:
      'Фото в медиатеке. Чтобы поставить его в материал, используйте его id. ' +
      'Если важное (лицо) не в центре - задайте точку фокуса (set_photo_focus).',
    media: photoForChat(ctx, doc),
    warnings: info.warnings,
  }
}

export function registerMediaTools(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    'upload_photo',
    {
      title: 'Загрузить прикреплённое фото',
      description:
        'Загрузить в медиатеку сайта фото, которое редакция прикрепила к сообщению в чате. ' +
        `JPEG, PNG, WebP или AVIF, до ${PHOTO_LIMITS.maxBytes / 1024 / 1024} МБ. alt обязателен; ` +
        'автора и источник указывать, если они известны.',
      inputSchema: { file: chatFile, ...photoFields },
      annotations: { destructiveHint: false, openWorldHint: false },
      _meta: { 'openai/fileParams': ['file'] },
    },
    ({ file, ...fields }) =>
      run(() =>
        savePhoto(ctx, () => downloadPhoto(file.download_url), fields, [file.file_name], null),
      ),
  )

  server.registerTool(
    'import_photo_from_url',
    {
      title: 'Загрузить фото по ссылке',
      description:
        'Скачать фото по прямой ссылке (https://…) и положить в медиатеку сайта. ' +
        `JPEG, PNG, WebP или AVIF, до ${PHOTO_LIMITS.maxBytes / 1024 / 1024} МБ. ` +
        'Права на фото - ответственность редакции: подходят съёмки редакции, пресс-релизы, сайты брендов и героев. ' +
        'Фото фотоагентств, других изданий и из чужих соцсетей без разрешения брать нельзя - если сомневаешься, ' +
        'спроси редакцию. Источник по умолчанию - сама ссылка.',
      inputSchema: {
        url: z.string().trim().min(1).max(2000).describe('Прямая ссылка на файл фото'),
        ...photoFields,
      },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    ({ url, ...fields }) => run(() => savePhoto(ctx, () => downloadPhoto(url), fields, [], url)),
  )

  server.registerTool(
    'set_photo_focus',
    {
      title: 'Точка фокуса фото',
      description:
        'Указать, где на фото главное (обычно лицо): при кадрировании под обложку, карточки и соцсети ' +
        'это место останется в кадре. x - процент от левого края, y - процент от верхнего края (50/50 - центр).',
      inputSchema: {
        id: z.number().int().positive().describe('id фото в медиатеке'),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      },
      annotations: { idempotentHint: true },
    },
    ({ id, x, y }) =>
      run(async () => {
        await ensureDiskSpace(MEDIA_DIR)
        const doc = (await ctx.payload.update({
          collection: 'media',
          id,
          data: { focalX: Math.round(x), focalY: Math.round(y) },
          user: ctx.user,
          overrideAccess: false,
        })) as Media
        return {
          message: `Точка фокуса: ${doc.focalX}% слева, ${doc.focalY}% сверху. Размеры фото пересобраны.`,
          media: photoForChat(ctx, doc),
        }
      }),
  )
}
