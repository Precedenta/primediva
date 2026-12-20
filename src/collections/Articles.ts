import type { CollectionConfig } from 'payload'

import { isLoggedIn, publishedOrLoggedIn } from '@/access'
import { articleBlocks } from '@/blocks'
import { slugField } from '@/fields/slug'
import { enforceAdMarking, setPublishedAt } from '@/hooks/adMarking'
import { AD_MARKING_SUMMARY } from '@/lib/adMarking'
import { sanitizeCss } from '@/lib/customLayout/css'
import { parseLayoutHtml } from '@/lib/customLayout/html'

export const ARTICLE_TYPES = [
  { label: 'Главная история номера', value: 'cover_story' },
  { label: 'Интервью', value: 'interview' },
  { label: 'Статья', value: 'feature' },
  { label: 'Злободневное', value: 'topical' },
  { label: 'Партнёрский (платный)', value: 'partner' },
] as const

export type ArticleType = (typeof ARTICLE_TYPES)[number]['value']

const showAdFields = (data: Record<string, unknown> | undefined) => {
  const advertising = data?.advertising as { isAd?: boolean } | undefined
  return data?.type === 'partner' || Boolean(advertising?.isAd)
}

export const Articles: CollectionConfig = {
  slug: 'articles',
  labels: { singular: 'Материал', plural: 'Материалы' },
  defaultSort: '-publishedAt',
  admin: {
    group: 'Журнал',
    useAsTitle: 'title',
    defaultColumns: ['title', 'type', 'rubric', 'issue', 'publishedAt', '_status'],
    listSearchableFields: ['title', 'subtitle', 'slug'],
  },
  // Удаление - сначала в корзину, вернуть можно в админке.
  trash: true,
  access: {
    read: publishedOrLoggedIn,
    create: isLoggedIn,
    update: isLoggedIn,
    delete: isLoggedIn,
  },
  // Черновики, версии и отложенная публикация.
  versions: {
    drafts: { autosave: { interval: 3000 }, schedulePublish: true },
    maxPerDoc: 50,
  },
  hooks: {
    beforeChange: [enforceAdMarking, setPublishedAt],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Материал',
          fields: [
            { name: 'title', type: 'text', label: 'Заголовок', required: true },
            { name: 'subtitle', type: 'text', label: 'Подзаголовок' },
            { name: 'lead', type: 'textarea', label: 'Лид' },
            {
              name: 'heroImage',
              type: 'upload',
              relationTo: 'media',
              label: 'Главное фото',
              required: true,
              admin: { description: 'Важное на фото отметьте точкой фокуса в медиатеке.' },
            },
            {
              name: 'content',
              type: 'blocks',
              label: 'Содержание',
              labels: { singular: 'Блок', plural: 'Блоки' },
              blocks: articleBlocks,
            },
          ],
        },
        {
          label: 'Связи',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'type',
                  type: 'select',
                  label: 'Тип материала',
                  required: true,
                  defaultValue: 'feature',
                  options: [...ARTICLE_TYPES],
                },
                {
                  name: 'rubric',
                  type: 'relationship',
                  relationTo: 'rubrics',
                  label: 'Рубрика',
                  required: true,
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'issue',
                  type: 'relationship',
                  relationTo: 'issues',
                  label: 'Номер журнала',
                  admin: {
                    description: 'Необязательно: злободневные материалы выходят вне номеров.',
                  },
                },
                {
                  name: 'issueOrder',
                  type: 'number',
                  label: 'Порядок в номере',
                  admin: {
                    condition: (data) => Boolean(data?.issue),
                    description: '1 - первый в содержании номера.',
                  },
                },
              ],
            },
            {
              name: 'people',
              type: 'relationship',
              relationTo: 'people',
              hasMany: true,
              label: 'Героини и герои',
            },
            {
              name: 'brands',
              type: 'relationship',
              relationTo: 'brands',
              hasMany: true,
              label: 'Бренды',
            },
            {
              name: 'socialImage',
              type: 'upload',
              relationTo: 'media',
              label: 'Фото для соцсетей',
              admin: { description: 'Если не задано - берётся главное фото, кадр 1200×630.' },
            },
          ],
        },
        {
          label: 'Кредиты',
          fields: [
            {
              name: 'credits',
              type: 'array',
              label: 'Кредиты',
              labels: { singular: 'Кредит', plural: 'Кредиты' },
              admin: { description: 'Текст, фото, стиль, макияж и т. п.' },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'role',
                      type: 'text',
                      label: 'Роль',
                      required: true,
                      admin: { placeholder: 'Фото' },
                    },
                    { name: 'name', type: 'text', label: 'Имя', required: true },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: 'Своя вёрстка',
          description:
            'Вёрстку пишет агент из чата (HTML и CSS). Тексты редакции ставятся метками <pd-block> и выводятся как есть. ' +
            'JavaScript и внешние адреса не допускаются - сайт их отбрасывает.',
          fields: [
            {
              name: 'layoutMode',
              type: 'select',
              label: 'Как показывать материал',
              defaultValue: 'standard',
              options: [
                { label: 'Обычное оформление сайта', value: 'standard' },
                { label: 'Своя вёрстка', value: 'custom' },
              ],
            },
            {
              name: 'customLayout',
              type: 'group',
              label: 'Своя вёрстка',
              admin: { condition: (data) => data?.layoutMode === 'custom' },
              fields: [
                {
                  name: 'html',
                  type: 'code',
                  label: 'HTML',
                  admin: { language: 'html' },
                  validate: (
                    value: string | null | undefined,
                    { data }: { data: Partial<{ layoutMode: string }> },
                  ) => {
                    if (data?.layoutMode !== 'custom') return true
                    if (!value?.trim()) return 'Для своей вёрстки нужен HTML.'
                    const { problems } = parseLayoutHtml(value)
                    return problems.length
                      ? `Вёрстка не прошла проверку: ${problems.join('; ')}`
                      : true
                  },
                },
                {
                  name: 'css',
                  type: 'code',
                  label: 'CSS',
                  admin: { language: 'css' },
                  validate: (
                    value: string | null | undefined,
                    { data }: { data: Partial<{ layoutMode: string }> },
                  ) => {
                    if (data?.layoutMode !== 'custom') return true
                    const { problems } = sanitizeCss(value)
                    return problems.length ? `CSS не прошёл проверку: ${problems.join('; ')}` : true
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Реклама',
          fields: [
            {
              name: 'advertising',
              type: 'group',
              label: 'Маркировка рекламы',
              admin: { description: AD_MARKING_SUMMARY },
              fields: [
                {
                  name: 'isAd',
                  type: 'checkbox',
                  label: 'Реклама',
                  admin: { description: 'Для партнёрских материалов маркировка нужна всегда.' },
                },
                {
                  name: 'advertiserName',
                  type: 'text',
                  label: 'Рекламодатель (наименование)',
                  admin: { condition: showAdFields },
                },
                {
                  name: 'advertiserInn',
                  type: 'text',
                  label: 'ИНН рекламодателя',
                  admin: { condition: showAdFields },
                },
                {
                  name: 'erid',
                  type: 'text',
                  label: 'erid (токен из ОРД)',
                  admin: { condition: showAdFields },
                },
              ],
            },
          ],
        },
      ],
    },
    slugField(),
    {
      name: 'publishedAt',
      type: 'date',
      label: 'Дата публикации',
      index: true,
      admin: {
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMMM yyyy, HH:mm' },
        description: 'Ставится сама при первой публикации.',
      },
    },
  ],
}
