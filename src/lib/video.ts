// Видео в материалах: только VK Видео, Rutube и YouTube (TZ.md, раздел 2).
// Редакция вставляет обычную ссылку на ролик, здесь она превращается
// в адрес для встраивания (iframe).

export type VideoProvider = 'vk' | 'rutube' | 'youtube'

export type ParsedVideo = {
  provider: VideoProvider
  embedUrl: string
}

export const VIDEO_PROVIDER_NAMES: Record<VideoProvider, string> = {
  vk: 'VK Видео',
  rutube: 'Rutube',
  youtube: 'YouTube',
}

export const VIDEO_URL_ERROR =
  'Нужна ссылка на ролик VK Видео, Rutube или YouTube (например, https://rutube.ru/video/...).'

const YOUTUBE_ID = /^[\w-]{11}$/

export function parseVideoUrl(input: string | null | undefined): ParsedVideo | null {
  if (!input) return null
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null

  const host = url.hostname.replace(/^(www\.|m\.)/, '')
  const path = url.pathname

  // YouTube: watch?v=ID, youtu.be/ID, /shorts/ID, /embed/ID
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let id: string | null = null
    if (host === 'youtu.be') id = path.split('/')[1] ?? null
    else if (path === '/watch') id = url.searchParams.get('v')
    else {
      const m = path.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)
      id = m?.[1] ?? null
    }
    if (!id || !YOUTUBE_ID.test(id)) return null
    return { provider: 'youtube', embedUrl: `https://www.youtube-nocookie.com/embed/${id}` }
  }

  // Rutube: /video/ID/, /play/embed/ID, /shorts/ID
  if (host === 'rutube.ru') {
    const m = path.match(/^\/(?:video|play\/embed|shorts)\/([0-9a-f]{32})/i)
    if (!m) return null
    return { provider: 'rutube', embedUrl: `https://rutube.ru/play/embed/${m[1]}` }
  }

  // VK Видео: vkvideo.ru/video-123_456, vk.com/video-123_456,
  // vk.com/...?z=video-123_456, готовая ссылка video_ext.php
  if (host === 'vkvideo.ru' || host === 'vk.com' || host === 'vk.ru') {
    if (path === '/video_ext.php') {
      const oid = url.searchParams.get('oid')
      const id = url.searchParams.get('id')
      if (!oid || !id || !/^-?\d+$/.test(oid) || !/^\d+$/.test(id)) return null
      const embed = new URL('https://vkvideo.ru/video_ext.php')
      embed.searchParams.set('oid', oid)
      embed.searchParams.set('id', id)
      const hash = url.searchParams.get('hash')
      if (hash) embed.searchParams.set('hash', hash)
      return { provider: 'vk', embedUrl: embed.toString() }
    }
    const source = `${path} ${url.searchParams.get('z') ?? ''}`
    const m = source.match(/video(-?\d+)_(\d+)/)
    if (!m) return null
    return {
      provider: 'vk',
      embedUrl: `https://vkvideo.ru/video_ext.php?oid=${m[1]}&id=${m[2]}`,
    }
  }

  return null
}
