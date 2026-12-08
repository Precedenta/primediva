import { describe, expect, it } from 'vitest'

import { adDisclosureLine, getAdMarkingErrors, isAdvertisement, withErid } from '@/lib/adMarking'

const fullMarking = {
  isAd: true,
  advertiserName: 'ООО «Ромашка»',
  advertiserInn: '7700000000',
  erid: '2VtzqxABC',
}

describe('правило маркировки рекламы', () => {
  it('обычный материал - маркировка не нужна', () => {
    expect(isAdvertisement({ type: 'feature' })).toBe(false)
    expect(getAdMarkingErrors({ type: 'feature' })).toEqual([])
  })

  it('платный материал без маркировки - три ошибки на русском', () => {
    const errors = getAdMarkingErrors({ type: 'partner' })
    expect(errors.map((e) => e.path)).toEqual([
      'advertising.advertiserName',
      'advertising.advertiserInn',
      'advertising.erid',
    ])
    for (const error of errors) expect(error.message).toMatch(/[а-яё]/i)
  })

  it('признак «реклама» у любого типа требует маркировку', () => {
    expect(isAdvertisement({ type: 'interview', advertising: { isAd: true } })).toBe(true)
    expect(getAdMarkingErrors({ type: 'interview', advertising: { isAd: true, advertiserName: 'X' } })).toHaveLength(2)
  })

  it('пробелы вместо значений не считаются заполнением', () => {
    const errors = getAdMarkingErrors({
      type: 'partner',
      advertising: { advertiserName: '  ', advertiserInn: ' ', erid: '\t' },
    })
    expect(errors).toHaveLength(3)
  })

  it('ИНН: 10 или 12 цифр', () => {
    const check = (inn: string) =>
      getAdMarkingErrors({ type: 'partner', advertising: { ...fullMarking, advertiserInn: inn } })
    expect(check('7700000000')).toEqual([])
    expect(check('770000000000')).toEqual([])
    expect(check('77000')).toHaveLength(1)
    expect(check('77000000001')).toHaveLength(1)
    expect(check('77 00 000000')).toHaveLength(1)
  })

  it('полная маркировка - публиковать можно', () => {
    expect(getAdMarkingErrors({ type: 'partner', advertising: fullMarking })).toEqual([])
  })

  it('строка внизу страницы - по форме из ТЗ', () => {
    expect(adDisclosureLine(fullMarking)).toBe('Реклама. Рекламодатель: ООО «Ромашка», ИНН 7700000000. erid: 2VtzqxABC')
  })

  it('ссылка на рекламодателя получает erid', () => {
    expect(withErid('https://example.com/shop?x=1', 'abc')).toBe('https://example.com/shop?x=1&erid=abc')
    expect(withErid('https://example.com/', null)).toBe('https://example.com/')
    expect(withErid('/local', 'abc')).toBe('/local')
    expect(withErid('mailto:a@b.ru', 'abc')).toBe('mailto:a@b.ru')
  })
})
