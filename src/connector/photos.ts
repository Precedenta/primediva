// Загрузка фото из чата: скачать по ссылке (или файл, прикреплённый в
// ChatGPT), проверить, что это действительно фото, и что на сервере есть
// место. Пока нет хранилища S3, фото лежат на диске сервера (30 ГБ) -
// поэтому лимиты строгие.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { statfs } from 'node:fs/promises'
import http, { type IncomingMessage } from 'node:http'
import https from 'node:https'
import type { LookupFunction } from 'node:net'
import { BlockList, isIP } from 'node:net'

import sharp, { type Metadata } from 'sharp'

import { slugify } from '@/lib/slugify'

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

// Только для тестов: разрешить адреса внутри сети (тестовый сервер на
// localhost). В работе сайта всегда false.
export const _internal_photoFetch = { allowPrivate: false }

// --- Куда можно ходить за фото ----------------------------------------------
// Только в интернет: не на сам сервер, не во внутреннюю сеть, не в служебные
// адреса. Иначе чат (или чужая ссылка) мог бы заставить сервер прочитать то,
// что снаружи не видно.

const blocked = new BlockList()
const V4: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]
const V6: [string, number][] = [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
]
// Адреса вида ::ffff:127.0.0.1 BlockList сам сверяет с правилами IPv4.
for (const [net, prefix] of V4) blocked.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of V6) blocked.addSubnet(net, prefix, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  if (family === 6) return !blocked.check(address, 'ipv6')
  return false
}

export class PhotoError extends Error {}

const BLOCKED_HOST =
  'Эта ссылка ведёт не в интернет (внутренний адрес). Нужна обычная ссылка на фото.'

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4)
    const list = addresses as unknown as LookupAddress[]
    if (
      list.length === 0 ||
      (!_internal_photoFetch.allowPrivate && list.some((a) => !isPublicAddress(a.address)))
    ) {
      return callback(new PhotoError(BLOCKED_HOST), '', 4)
    }
    if (options.all) return (callback as (e: null, a: LookupAddress[]) => void)(null, list)
    callback(null, list[0].address, list[0].family)
  })
}

function checkUrl(url: URL) {
  const local = _internal_photoFetch.allowPrivate
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new PhotoError('Нужна ссылка, которая начинается с https://')
  if (url.username || url.password) throw new PhotoError('Ссылка с логином и паролем не подходит.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && !local && !isPublicAddress(host)) throw new PhotoError(BLOCKED_HOST)
}

function request(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  const client = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        lookup: safeLookup,
        signal,
        headers: {
          'User-Agent': 'PRIME DIVA media import',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
          'Accept-Encoding': 'identity',
        },
      },
      resolve,
    )
    req.on('error', reject)
  })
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
      checkUrl(url)
      const response = await request(url, controller.signal)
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
