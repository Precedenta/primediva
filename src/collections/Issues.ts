import type { CollectionConfig } from 'payload'

import { isLoggedIn, publishedOrLoggedIn } from '@/access'
import { slugField } from '@/fields/slug'

export const Issues: CollectionConfig = {
  slug: 'issues',
  labels: { singular: 'Номер', plural: 'Номера' },
  defaultSort: '-releaseDate',
  admin: {
    group: 'Журнал',
    useAsTitle: 'title',
    defaultColumns: ['title', 'number', 'releaseDate', '_status'],
  },
  // Удаление - сначала в корзину, вернуть можно в админке.
  trash: true,
  access: {
    read: publishedOrLoggedIn,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isLoggedIn,
  },
  // Статус «черновик / опубликован» - через черновики Payload.
  versions: {
    drafts: { schedulePublish: true },
    maxPerDoc: 30,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'title',
          type: 'text',
          label: 'Название',
          required: true,
          admin: { description: 'Например: «Декабрь 2026».' },
        },
        { name: 'number', type: 'number', label: 'Номер по порядку', required: true, unique: true, min: 1 },
      ],
    },
    slugField(),
    {
      name: 'releaseDate',
      type: 'date',
      label: 'Дата выхода',
      required: true,
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMMM yyyy' } },
    },
    {
      name: 'cover',
      type: 'group',
      label: 'Обложка',
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          label: 'Фото обложки',
          required: true,
          admin: { description: 'Вертикальное фото, пропорции 4:5. Важное - отметьте точкой фокуса в медиатеке.' },
        },
        { name: 'person', type: 'relationship', relationTo: 'people', label: 'Героиня обложки' },
        {
          name: 'lines',
          type: 'array',
          label: 'Выносы на обложку',
          labels: { singular: 'Вынос', plural: 'Выносы' },
          fields: [{ name: 'text', type: 'text', label: 'Текст', required: true }],
        },
      ],
    },
    {
      // Материалы номера: показываются здесь через связь из материалов.
      // Порядок - поле «Порядок в номере» у каждого материала.
      name: 'articles',
      type: 'join',
      label: 'Материалы номера',
      collection: 'articles',
      on: 'issue',
      defaultSort: 'issueOrder',
      defaultLimit: 50,
      admin: {
        defaultColumns: ['title', 'type', 'issueOrder', '_status'],
        description: 'Чтобы добавить материал, выберите этот номер в самом материале. Порядок - поле «Порядок в номере».',
      },
    },
  ],
}
