// Загрузка фото из чата: скачать по ссылке (или файл, прикреплённый в
// ChatGPT), проверить, что это действительно фото, и что на сервере есть
// место. Пока нет хранилища S3, фото лежат на диске сервера (30 ГБ) -
// поэтому лимиты строгие.
import { statfs } from 'node:fs/promises'

import sharp, { type Metadata } from 'sharp'

import { slugify } from '@/lib/slugify'

import { _internal_outbound, checkPublicUrl, outboundGet, SafeNetError as PhotoError } from './net'

// Ошибки загрузки фото (и запрета адреса) - понятные сообщения для чата.
export { PhotoError }
// Только для тестов: разрешить адреса внутри сети (тестовый сервер на localhost).
export { _internal_outbound as _internal_photoFetch }
export { isPublicAddress } from './net'

const MB = 1024 * 1024

export const PHOTO_LIMITS = {
  // одно фото - не больше 10 МБ (решение владельца, декабрь 2026)
  maxBytes: 10 * MB,
  timeoutMs: 20_000,
  maxRedirects: 3,
  // фото меньше этого по большей стороне на сайте будет мутным - предупреждаем
  sharpSide: 1200,
  // сколько фото один сотрудник может загрузить из чата за час
  perHour: 60,
}

// Сколько места оставить свободным на диске сервера (ГБ): ниже - загрузка
// из чата отклоняется. Переменная MEDIA_MIN_FREE_GB, по умолчанию 4.
export function minFreeBytes(): number {
  const gb = Number(process.env.MEDIA_MIN_FREE_GB)
  return (Number.isFinite(gb) && gb > 0 ? gb : 4) * 1024 * MB
}

const TOO_BIG = `Фото больше ${PHOTO_LIMITS.maxBytes / MB} МБ. Уменьшите его или загрузите в админке.`

export type Downloaded = { data: Buffer; url: string; contentType: string | null }

export async function downloadPhoto(raw: string): Promise<Downloaded> {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new PhotoError('Это не ссылка. Нужна полная ссылка на фото: https://…')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PHOTO_LIMITS.timeoutMs)
  try {
    for (let redirects = 0; ; redirects++) {
      checkPublicUrl(url)
      const response = await outboundGet(url, {
        signal: controller.signal,
        accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
      })
      const status = response.statusCode ?? 0
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume()
        if (redirects >= PHOTO_LIMITS.maxRedirects)
          throw new PhotoError('Слишком много переадресаций по ссылке.')
        url = new URL(response.headers.location, url)
        continue
      }
      if (status !== 200) {
        response.resume()
        throw new PhotoError(
          `Сайт с фото ответил ошибкой ${status}. Возможно, ссылка устарела или фото закрыто.`,
        )
      }
      const declared = Number(response.headers['content-length'])
      if (declared > PHOTO_LIMITS.maxBytes) {
        response.destroy()
        throw new PhotoError(TOO_BIG)
      }
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of response) {
        size += (chunk as Buffer).length
        if (size > PHOTO_LIMITS.maxBytes) {
          response.destroy()
          throw new PhotoError(TOO_BIG)
        }
        chunks.push(chunk as Buffer)
      }
      const type = response.headers['content-type']
      return { data: Buffer.concat(chunks), url: url.toString(), contentType: type ?? null }
    }
  } catch (error) {
    if (error instanceof PhotoError) throw error
    if (controller.signal.aborted)
      throw new PhotoError('Фото скачивается слишком долго. Попробуйте другую ссылку.')
    if (error instanceof Error && error.cause instanceof PhotoError) throw error.cause
    throw new PhotoError(
      `Не удалось скачать фото: ${error instanceof Error ? error.message : 'ошибка сети'}.`,
    )
  } finally {
    clearTimeout(timer)
  }
}

// --- Что внутри файла -------------------------------------------------------
// Тип определяется по содержимому, а не по имени или заголовку сайта.

const FORMATS: Record<string, { mimetype: string; ext: string }> = {
  jpeg: { mimetype: 'image/jpeg', ext: 'jpg' },
  png: { mimetype: 'image/png', ext: 'png' },
  webp: { mimetype: 'image/webp', ext: 'webp' },
}

export type PhotoInfo = {
  mimetype: string
  ext: string
  width: number
  height: number
  warnings: string[]
}

export async function inspectPhoto(data: Buffer): Promise<PhotoInfo> {
  let meta: Metadata
  try {
    meta = await sharp(data).metadata()
  } catch {
    throw new PhotoError('Это не фото (или файл повреждён). Подходят JPEG, PNG, WebP, AVIF.')
  }
  const format =
    meta.format === 'heif' && meta.compression === 'av1'
      ? { mimetype: 'image/avif', ext: 'avif' }
      : FORMATS[meta.format ?? '']
  if (!format) throw new PhotoError('Формат не подходит: нужны JPEG, PNG, WebP или AVIF.')
  if (meta.pages && meta.pages > 1) throw new PhotoError('Анимированные картинки не подходят.')
  const width = meta.autoOrient?.width ?? meta.width ?? 0
  const height = meta.autoOrient?.height ?? meta.height ?? 0
  if (!width || !height) throw new PhotoError('Не удалось прочитать размер фото.')
  const warnings: string[] = []
  if (Math.max(width, height) < PHOTO_LIMITS.sharpSide) {
    warnings.push(
      `Фото маленькое (${width}×${height}): на весь экран будет мутным. Лучше найти крупнее - от ${PHOTO_LIMITS.sharpSide} px.`,
    )
  }
  return { ...format, width, height, warnings }
}

// --- Место на диске ---------------------------------------------------------

export async function ensureDiskSpace(dir: string) {
  const stats = await statfs(dir).catch(() => statfs(process.cwd()))
  const free = Number(stats.bavail) * Number(stats.bsize)
  if (free < minFreeBytes()) {
    throw new PhotoError(
      'На сервере заканчивается место, загрузка фото из чата временно выключена. ' +
        'Сообщите разработчику: нужно подключить хранилище для фото.',
    )
  }
}

// Имя файла: из названия файла или ссылки, латиницей; иначе из alt.
export function photoFileName(ext: string, ...candidates: (string | null | undefined)[]): string {
  for (const candidate of candidates) {
    if (!candidate) continue
    const base =
      candidate
        .split(/[/\\]/)
        .pop()
        ?.replace(/\.[a-z0-9]{2,5}$/i, '') ?? ''
    const slug = slugify(decodeURIComponentSafe(base)).slice(0, 60).replace(/-+$/, '')
    if (slug) return `${slug}.${ext}`
  }
  return `photo.${ext}`
}

function decodeURIComponentSafe(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
