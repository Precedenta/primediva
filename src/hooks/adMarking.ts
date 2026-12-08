import { type CollectionBeforeChangeHook, ValidationError } from 'payload'

import { type AdvertisingFields, getAdMarkingErrors } from '@/lib/adMarking'

type ArticleLike = {
  _status?: 'draft' | 'published' | null
  type?: string | null
  advertising?: AdvertisingFields | null
}

// Значения из изменения поверх сохранённых: при частичном обновлении
// (например, только смена статуса) берём остальное из документа.
function mergeDefined<T extends object>(base: T | null | undefined, patch: T | null | undefined): T {
  const result = { ...(base ?? {}) } as Record<string, unknown>
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value !== undefined) result[key] = value
  }
  return result as T
}

// Правило маркировки рекламы (TZ.md, раздел 2): публикация платного или
// рекламного материала без рекламодателя, ИНН и erid отклоняется.
// Черновик сохранять можно. Не ослаблять и не обходить; покрыто тестами
// (tests/unit/adMarking.test.ts, tests/int/adMarking.int.spec.ts).
export const enforceAdMarking: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  const incoming = data as ArticleLike
  const original = (originalDoc ?? {}) as ArticleLike

  const status = incoming._status ?? original._status
  if (status !== 'published') return data

  const errors = getAdMarkingErrors({
    type: incoming.type ?? original.type,
    advertising: mergeDefined(original.advertising, incoming.advertising),
  })

  if (errors.length > 0) {
    throw new ValidationError({ collection: 'articles', errors }, req.t)
  }
  return data
}

// Дата публикации ставится сама при первой публикации, если её не задали.
export const setPublishedAt: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const status = data._status ?? originalDoc?._status
  if (status === 'published' && !data.publishedAt && !originalDoc?.publishedAt) {
    return { ...data, publishedAt: new Date().toISOString() }
  }
  return data
}
