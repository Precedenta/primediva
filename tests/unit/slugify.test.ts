import { describe, expect, it } from 'vitest'

import { isReservedSlug, slugify } from '@/lib/slugify'

describe('адрес из заголовка (slug)', () => {
  it('транслитерация русского', () => {
    expect(slugify('Декабрь 2026')).toBe('dekabr-2026')
    expect(slugify('Щедрость и шёлк')).toBe('shchedrost-i-shelk')
    expect(slugify('Анна Северова: «Успех — это время на себя»')).toBe('anna-severova-uspekh-eto-vremya-na-sebya')
  })

  it('латиница, диакритика, лишние символы', () => {
    expect(slugify('Atelier Nord')).toBe('atelier-nord')
    expect(slugify('Café  ×  Crème!')).toBe('cafe-creme')
    expect(slugify('  --привет--  ')).toBe('privet')
  })

  it('не длиннее 80 символов и без дефиса на конце', () => {
    const slug = slugify('очень '.repeat(40))
    expect(slug.length).toBeLessThanOrEqual(80)
    expect(slug.endsWith('-')).toBe(false)
  })

  it('служебные адреса заняты', () => {
    expect(isReservedSlug('admin')).toBe(true)
    expect(isReservedSlug('issues')).toBe(true)
    expect(isReservedSlug('stil')).toBe(false)
  })
})
