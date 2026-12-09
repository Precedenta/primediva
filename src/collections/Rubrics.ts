import type { CollectionConfig } from 'payload'

import { anyone, isLoggedIn } from '@/access'
import { slugField } from '@/fields/slug'

export const Rubrics: CollectionConfig = {
  slug: 'rubrics',
  labels: { singular: 'Рубрика', plural: 'Рубрики' },
  defaultSort: 'order',
  admin: {
    group: 'Журнал',
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'order'],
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
    { name: 'title', type: 'text', label: 'Название', required: true },
    slugField({ topLevel: true, conflictWith: 'pages' }),
    { name: 'description', type: 'textarea', label: 'Описание' },
    {
      name: 'order',
      type: 'number',
      label: 'Порядок',
      defaultValue: 0,
      admin: { position: 'sidebar', description: 'Меньше - выше в списках.' },
    },
  ],
}
