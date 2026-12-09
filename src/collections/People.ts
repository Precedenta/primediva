import type { CollectionConfig } from 'payload'

import { anyone, isLoggedIn } from '@/access'
import { slugField } from '@/fields/slug'

// Героини и герои материалов. Название коллекции нейтральное (TZ.md):
// в ней и мужчины.
export const People: CollectionConfig = {
  slug: 'people',
  labels: { singular: 'Персона', plural: 'Персоны' },
  admin: {
    group: 'Журнал',
    useAsTitle: 'name',
    defaultColumns: ['name', 'description', 'updatedAt'],
  },
  // Удаление - сначала в корзину, вернуть можно в админке.
  trash: true,
  access: {
    read: anyone,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isLoggedIn,
  },
  fields: [
    { name: 'name', type: 'text', label: 'Имя', required: true },
    slugField({ from: 'name' }),
    { name: 'description', type: 'textarea', label: 'Коротко о человеке' },
    { name: 'photo', type: 'upload', relationTo: 'media', label: 'Фото' },
    {
      name: 'socials',
      type: 'array',
      label: 'Соцсети',
      labels: { singular: 'Ссылка', plural: 'Ссылки' },
      fields: [
        { name: 'label', type: 'text', label: 'Название', required: true },
        { name: 'url', type: 'text', label: 'Ссылка', required: true },
      ],
    },
  ],
}
