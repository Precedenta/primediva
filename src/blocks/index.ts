import type { Block } from 'payload'

import { parseVideoUrl, VIDEO_URL_ERROR } from '@/lib/video'

// Блоки контента материалов и страниц (TZ.md, раздел 2).

export const TextBlock: Block = {
  slug: 'text',
  labels: { singular: 'Текст', plural: 'Текст' },
  fields: [{ name: 'body', type: 'richText', label: 'Текст', required: true }],
}

export const QaBlock: Block = {
  slug: 'qa',
  labels: { singular: 'Вопрос - ответ', plural: 'Вопрос - ответ' },
  fields: [
    { name: 'question', type: 'textarea', label: 'Вопрос редакции', required: true },
    { name: 'answer', type: 'richText', label: 'Ответ героини', required: true },
  ],
}

export const QuoteBlock: Block = {
  slug: 'quote',
  labels: { singular: 'Цитата-вынос', plural: 'Цитаты-выносы' },
  fields: [
    { name: 'text', type: 'textarea', label: 'Цитата', required: true },
    { name: 'author', type: 'text', label: 'Чьи слова', admin: { description: 'Необязательно.' } },
  ],
}

export const ImageBlock: Block = {
  slug: 'image',
  labels: { singular: 'Фото', plural: 'Фото' },
  fields: [
    { name: 'image', type: 'upload', relationTo: 'media', label: 'Фото', required: true },
    {
      name: 'caption',
      type: 'text',
      label: 'Подпись',
      admin: { description: 'Если пусто - берётся подпись из медиатеки.' },
    },
    {
      name: 'photographer',
      type: 'text',
      label: 'Автор съёмки',
      admin: { description: 'Если пусто - берётся из медиатеки.' },
    },
  ],
}

export const GalleryBlock: Block = {
  slug: 'gallery',
  labels: { singular: 'Галерея', plural: 'Галереи' },
  fields: [
    {
      name: 'images',
      type: 'array',
      label: 'Фото',
      labels: { singular: 'Фото', plural: 'Фото' },
      minRows: 2,
      required: true,
      fields: [
        { name: 'image', type: 'upload', relationTo: 'media', label: 'Фото', required: true },
        { name: 'caption', type: 'text', label: 'Подпись' },
      ],
    },
  ],
}

export const VideoBlock: Block = {
  slug: 'video',
  labels: { singular: 'Видео', plural: 'Видео' },
  fields: [
    {
      name: 'url',
      type: 'text',
      label: 'Ссылка на ролик',
      required: true,
      admin: { description: 'VK Видео, Rutube или YouTube - обычная ссылка на страницу ролика.' },
      validate: (value: string | null | undefined) => {
        if (!value) return 'Вставьте ссылку на ролик.'
        return parseVideoUrl(value) ? true : VIDEO_URL_ERROR
      },
    },
    { name: 'caption', type: 'text', label: 'Подпись' },
  ],
}

export const DividerBlock: Block = {
  slug: 'divider',
  labels: { singular: 'Разделитель', plural: 'Разделители' },
  fields: [],
}

export const articleBlocks: Block[] = [
  TextBlock,
  QaBlock,
  QuoteBlock,
  ImageBlock,
  GalleryBlock,
  VideoBlock,
  DividerBlock,
]

export const pageBlocks: Block[] = [TextBlock, QuoteBlock, ImageBlock, GalleryBlock, VideoBlock, DividerBlock]
