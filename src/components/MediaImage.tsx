import Image from 'next/image'

import type { Media } from '@/payload-types'

type SizeName = keyof NonNullable<Media['sizes']>

type Props = {
  media: Media | null
  size?: SizeName
  // CSS-подсказка браузеру, какой ширины будет картинка (для srcset).
  sizes?: string
  className?: string
  priority?: boolean
  // Заполнить родителя (родителю нужны position: relative и размеры).
  fill?: boolean
}

// Payload отдаёт адрес файла с доменом сайта (http://site/api/media/file/...).
// Оптимизатор next/image принимает свои картинки только по относительному
// адресу - домен убираем.
export function mediaPath(url: string | null | undefined): string | null {
  if (!url) return null
  return url.replace(/^https?:\/\/[^/]+(?=\/api\/media\/)/, '')
}

// Картинка из медиатеки: нужный размер, alt и точка фокуса.
export function MediaImage({ media, size, sizes, className, priority, fill }: Props) {
  if (!media) return null
  const variant = size ? media.sizes?.[size] : undefined
  const src = mediaPath(variant?.url || media.url)
  if (!src) return null

  const objectPosition =
    typeof media.focalX === 'number' && typeof media.focalY === 'number'
      ? `${media.focalX}% ${media.focalY}%`
      : undefined

  if (fill) {
    return (
      <Image
        src={src}
        alt={media.alt}
        fill
        sizes={sizes ?? '100vw'}
        priority={priority}
        className={className}
        style={{ objectFit: 'cover', objectPosition }}
      />
    )
  }

  const width = variant?.width ?? media.width ?? 1200
  const height = variant?.height ?? media.height ?? 800
  return (
    <Image
      src={src}
      alt={media.alt}
      width={width}
      height={height}
      sizes={sizes ?? '100vw'}
      priority={priority}
      className={className}
      style={{ objectPosition }}
    />
  )
}
