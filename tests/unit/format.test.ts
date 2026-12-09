import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatMonth,
  pad2,
  pluralRu,
  readingMinutes,
  readingTimeLabel,
} from '@/lib/format'
import type { Article } from '@/payload-types'

const FORMS = ['минута', 'минуты', 'минут'] as const

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: null,
    children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', text, version: 1 }] }],
  },
})

describe('pluralRu', () => {
  it.each([
    [1, 'минута'],
    [2, 'минуты'],
    [4, 'минуты'],
    [5, 'минут'],
    [11, 'минут'],
    [12, 'минут'],
    [21, 'минута'],
    [22, 'минуты'],
    [111, 'минут'],
  ])('%i -> %s', (n, form) => {
    expect(pluralRu(n, FORMS)).toBe(form)
  })
})

describe('readingMinutes', () => {
  it('пустой материал - 0 и без подписи', () => {
    expect(readingMinutes([])).toBe(0)
    expect(readingTimeLabel(0)).toBeNull()
  })

  it('считает текст, вопросы, ответы и цитаты', () => {
    const words = (n: number) => Array.from({ length: n }, () => 'слово').join(' ')
    const blocks = [
      { blockType: 'text', body: paragraph(words(300)) },
      { blockType: 'qa', question: words(30), answer: paragraph(words(200)) },
      { blockType: 'quote', text: words(10) },
      { blockType: 'divider' },
    ] as unknown as Article['content']
    // 540 слов / 180 в минуту
    expect(readingMinutes(blocks)).toBe(3)
    expect(readingTimeLabel(3)).toBe('3 минуты чтения')
  })

  it('короткий текст - минимум минута', () => {
    expect(readingMinutes([], ['Короткий лид'])).toBe(1)
  })
})

describe('pad2', () => {
  it('дополняет до двух цифр', () => {
    expect(pad2(1)).toBe('01')
    expect(pad2(12)).toBe('12')
  })
})

describe('даты', () => {
  it('без «г.» в конце, по московскому времени', () => {
    expect(formatDate('2026-12-07T22:30:00.000Z')).toBe('8 декабря 2026')
    expect(formatMonth('2026-12-01T09:00:00.000Z')).toBe('декабрь 2026')
    expect(formatDate(null)).toBeNull()
  })
})
