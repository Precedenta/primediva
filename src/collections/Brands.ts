import type { CollectionConfig } from 'payload'

import { anyone, isLoggedIn } from '@/access'

export const Brands: CollectionConfig = {
  slug: 'brands',
  labels: { singular: 'Бренд', plural: 'Бренды' },
  admin: {
    group: 'Журнал',
    useAsTitle: 'name',
    defaultColumns: ['name', 'website', 'updatedAt'],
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
    { name: 'name', type: 'text', label: 'Название', required: true },
    { name: 'logo', type: 'upload', relationTo: 'media', label: 'Логотип' },
    { name: 'website', type: 'text', label: 'Сайт' },
    { name: 'description', type: 'textarea', label: 'Описание' },
  ],
}
