'use client'

import { useState } from 'react'

import { parseVideoUrl, VIDEO_PROVIDER_NAMES } from '@/lib/video'

// Видео грузится только по нажатию: до этого VK, Rutube или YouTube
// не получают никаких данных читателя (CLAUDE.md, «Данные и право»).
export function VideoEmbed({ url, caption }: { url: string; caption?: string | null }) {
  const [active, setActive] = useState(false)
  const video = parseVideoUrl(url)
  if (!video) return null
  const provider = VIDEO_PROVIDER_NAMES[video.provider]

  return (
    <figure className="my-10">
      <div className="relative aspect-video w-full overflow-hidden bg-neutral-900">
        {active ? (
          <iframe
            src={video.embedUrl}
            title={caption || `Видео ${provider}`}
            className="absolute inset-0 h-full w-full"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={() => setActive(true)}
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
          >
            <span aria-hidden className="text-5xl leading-none">
              ▶
            </span>
            <span className="text-sm">Смотреть видео ({provider})</span>
            <span className="max-w-xs text-xs text-neutral-400">
              Видео загрузится с {provider} после нажатия
            </span>
          </button>
        )}
      </div>
      {caption ? <figcaption className="mt-2 text-sm text-neutral-600">{caption}</figcaption> : null}
    </figure>
  )
}
