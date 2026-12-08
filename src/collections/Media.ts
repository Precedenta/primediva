import path from 'path'
import type { CollectionConfig } from 'payload'

import { anyone, isLoggedIn } from '@/access'

const webp = { format: 'webp' as const, options: { quality: 80 } }

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Медиафайл', plural: 'Медиатека' },
  admin: {
    group: 'Сайт',
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'photographer', 'updatedAt'],
  },
  access: {
    read: anyone,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isLoggedIn,
  },
  upload: {
    // Папка для файлов, пока нет S3 (шаг 3): в контейнере - том /app/media.
    staticDir: process.env.MEDIA_DIR || path.resolve(process.cwd(), 'media'),
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    // Точка фокуса: при кадрировании под разные форматы важное остаётся в кадре.
    focalPoint: true,
    crop: true,
    adminThumbnail: 'small',
    // Размеры для сайта. Все в WebP; кадрирование - по точке фокуса.
    imageSizes: [
      { name: 'small', width: 640, formatOptions: webp },
      { name: 'medium', width: 1280, formatOptions: webp },
      { name: 'large', width: 2048, formatOptions: webp },
      // обложки и карточки: вертикаль 4:5
      { name: 'portrait', width: 960, height: 1200, formatOptions: webp },
      // первый экран материала: 3:2
      { name: 'landscape', width: 1800, height: 1200, formatOptions: webp },
      // карточка для соцсетей
      { name: 'og', width: 1200, height: 630, formatOptions: { format: 'jpeg', options: { quality: 85 } } },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Описание для незрячих (alt)',
      required: true,
      admin: { description: 'Что на фото, коротко: «Анна Иванова в студии». Обязательно.' },
    },
    { name: 'caption', type: 'text', label: 'Подпись' },
    { name: 'photographer', type: 'text', label: 'Автор съёмки' },
  ],
}
