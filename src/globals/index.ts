import type { Field, GlobalConfig } from 'payload'

import { anyone, isAdmin, isAdminUser } from '@/access'

// Глобальные настройки видит и меняет только администратор
// (TZ.md, раздел 2: «Редактор не видит настроек»). Читать их может сайт.
const settingsAccess = { read: anyone, update: isAdmin }
const hiddenForEditors = ({ user }: { user: unknown }) =>
  !isAdminUser(user as { role?: string } | null)

// Ссылка меню: на рубрику, страницу или произвольный адрес.
const linkFields: Field[] = [
  {
    type: 'row',
    fields: [
      { name: 'label', type: 'text', label: 'Текст', required: true },
      {
        name: 'kind',
        type: 'select',
        label: 'Куда ведёт',
        required: true,
        defaultValue: 'rubric',
        options: [
          { label: 'Рубрика', value: 'rubric' },
          { label: 'Страница', value: 'page' },
          { label: 'Адрес', value: 'url' },
        ],
      },
    ],
  },
  {
    name: 'rubric',
    type: 'relationship',
    relationTo: 'rubrics',
    label: 'Рубрика',
    required: true,
    admin: { condition: (_, sibling) => sibling?.kind === 'rubric' },
  },
  {
    name: 'page',
    type: 'relationship',
    relationTo: 'pages',
    label: 'Страница',
    required: true,
    admin: { condition: (_, sibling) => sibling?.kind === 'page' },
  },
  {
    name: 'url',
    type: 'text',
    label: 'Адрес',
    required: true,
    admin: {
      condition: (_, sibling) => sibling?.kind === 'url',
      description: 'Например: /issues или https://t.me/primediva',
    },
  },
]

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Сайт',
  access: settingsAccess,
  admin: { group: 'Настройки', hidden: hiddenForEditors },
  fields: [
    { name: 'siteName', type: 'text', label: 'Название', required: true, defaultValue: 'PRIME DIVA' },
    { name: 'tagline', type: 'text', label: 'Слоган' },
    {
      name: 'metrikaId',
      type: 'text',
      label: 'ID Яндекс Метрики',
      admin: { description: 'Только цифры. Счётчик подключится на шаге с формами и cookie.' },
      validate: (value: string | null | undefined) =>
        !value || /^\d+$/.test(value) ? true : 'ID Метрики - только цифры.',
    },
    {
      name: 'socials',
      type: 'array',
      label: 'Соцсети журнала',
      labels: { singular: 'Ссылка', plural: 'Ссылки' },
      fields: [
        { name: 'label', type: 'text', label: 'Название', required: true },
        { name: 'url', type: 'text', label: 'Ссылка', required: true },
      ],
    },
  ],
}

export const Navigation: GlobalConfig = {
  slug: 'navigation',
  label: 'Навигация',
  access: settingsAccess,
  admin: { group: 'Настройки', hidden: hiddenForEditors },
  fields: [
    {
      name: 'items',
      type: 'array',
      label: 'Пункты меню',
      labels: { singular: 'Пункт', plural: 'Пункты' },
      fields: linkFields,
    },
  ],
}

export const Footer: GlobalConfig = {
  slug: 'footer',
  label: 'Подвал',
  access: settingsAccess,
  admin: { group: 'Настройки', hidden: hiddenForEditors },
  fields: [
    {
      name: 'links',
      type: 'array',
      label: 'Ссылки',
      labels: { singular: 'Ссылка', plural: 'Ссылки' },
      fields: linkFields,
    },
    { name: 'note', type: 'textarea', label: 'Текст внизу', admin: { description: 'Например, © и выходные данные.' } },
  ],
}
