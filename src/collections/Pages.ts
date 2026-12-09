import type { CollectionConfig } from 'payload'

import { isLoggedIn, publishedOrLoggedIn } from '@/access'
import { pageBlocks } from '@/blocks'
import { slugField } from '@/fields/slug'

// Статические страницы: о журнале, рекламодателям, контакты, политика
// конфиденциальности, согласие на обработку ПДн.
export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Страница', plural: 'Страницы' },
  admin: {
    group: 'Сайт',
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', '_status', 'updatedAt'],
  },
  // Удаление - сначала в корзину, вернуть можно в админке.
  trash: true,
  access: {
    read: publishedOrLoggedIn,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isLoggedIn,
  },
  versions: {
    drafts: { autosave: { interval: 3000 } },
    maxPerDoc: 30,
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Страница',
          fields: [
            { name: 'title', type: 'text', label: 'Заголовок', required: true },
            {
              name: 'content',
              type: 'blocks',
              label: 'Содержание',
              labels: { singular: 'Блок', plural: 'Блоки' },
              blocks: pageBlocks,
            },
          ],
        },
      ],
    },
    slugField({ topLevel: true, conflictWith: 'rubrics' }),
  ],
}
