import type { CollectionSlug, TextField } from 'payload'
import { text } from 'payload/shared'

import { isReservedSlug, slugify } from '@/lib/slugify'

type SlugOptions = {
  // Из какого поля делать адрес, если редакция его не задала.
  from?: string
  // Рубрики и страницы живут на первом уровне (/<slug>): нельзя занимать
  // служебные адреса сайта.
  topLevel?: boolean
  // Коллекция, с которой нельзя делить адрес (рубрики <-> страницы).
  conflictWith?: CollectionSlug
}

export function slugField({ from = 'title', topLevel = false, conflictWith }: SlugOptions = {}): TextField {
  return {
    name: 'slug',
    type: 'text',
    label: 'Адрес (slug)',
    required: true,
    unique: true,
    index: true,
    admin: {
      position: 'sidebar',
      description:
        'Часть адреса страницы, латиницей. Если оставить пустым - заполнится из заголовка.',
    },
    hooks: {
      beforeValidate: [
        ({ value, data, originalDoc }) => {
          if (typeof value === 'string' && value.trim()) return slugify(value)
          const source = data?.[from] ?? originalDoc?.[from]
          return typeof source === 'string' && source.trim() ? slugify(source) : value
        },
      ],
    },
    validate: async (value, options) => {
      if (typeof value === 'string' && value) {
        if (topLevel && isReservedSlug(value)) {
          return `Адрес «${value}» занят разделом сайта, выберите другой.`
        }
        if (conflictWith) {
          const { totalDocs } = await options.req.payload.count({
            collection: conflictWith,
            where: { slug: { equals: value } },
            req: options.req,
          })
          if (totalDocs > 0) {
            return `Адрес «${value}» уже занят (${conflictWith === 'pages' ? 'страницей' : 'рубрикой'}), выберите другой.`
          }
        }
      }
      return text(value, options)
    },
  }
}
