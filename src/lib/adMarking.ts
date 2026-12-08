// Маркировка рекламы (TZ.md, раздел 2, «Правило маркировки»).
//
// Если материал платный (тип `partner`) или отмечен признаком «Реклама»,
// опубликовать его можно только с заполненными рекламодателем, ИНН и erid.
// Черновик сохранять можно. Правило проверяется на сервере (хук коллекции
// articles) и покрыто тестами - не ослаблять и не обходить.

export type AdvertisingFields = {
  isAd?: boolean | null
  advertiserName?: string | null
  advertiserInn?: string | null
  erid?: string | null
}

export type AdMarkingSubject = {
  type?: string | null
  advertising?: AdvertisingFields | null
}

export type AdMarkingError = { path: string; message: string }

export const AD_MARKING_SUMMARY =
  'Рекламный материал нельзя опубликовать без маркировки: укажите рекламодателя, ИНН и erid. Черновик сохранить можно.'

// ИНН: 10 цифр у организации, 12 - у ИП и физлица.
const INN_PATTERN = /^(\d{10}|\d{12})$/

const filled = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0

export function isAdvertisement(doc: AdMarkingSubject): boolean {
  return doc.type === 'partner' || Boolean(doc.advertising?.isAd)
}

export function getAdMarkingErrors(doc: AdMarkingSubject): AdMarkingError[] {
  if (!isAdvertisement(doc)) return []

  const ad = doc.advertising ?? {}
  const errors: AdMarkingError[] = []

  if (!filled(ad.advertiserName)) {
    errors.push({
      path: 'advertising.advertiserName',
      message: 'Укажите рекламодателя (наименование) - без этого рекламу публиковать нельзя.',
    })
  }

  if (!filled(ad.advertiserInn)) {
    errors.push({
      path: 'advertising.advertiserInn',
      message: 'Укажите ИНН рекламодателя - без этого рекламу публиковать нельзя.',
    })
  } else if (!INN_PATTERN.test(ad.advertiserInn.trim())) {
    errors.push({
      path: 'advertising.advertiserInn',
      message: 'ИНН - это 10 цифр (организация) или 12 цифр (ИП), без пробелов и букв.',
    })
  }

  if (!filled(ad.erid)) {
    errors.push({
      path: 'advertising.erid',
      message: 'Укажите erid (токен из ОРД) - без этого рекламу публиковать нельзя.',
    })
  }

  return errors
}

// Строка для низа страницы рекламного материала.
export function adDisclosureLine(ad: AdvertisingFields): string {
  return `Реклама. Рекламодатель: ${ad.advertiserName?.trim() ?? ''}, ИНН ${ad.advertiserInn?.trim() ?? ''}. erid: ${ad.erid?.trim() ?? ''}`
}

// Ссылка на сайт рекламодателя с параметром erid. Относительные и
// нераспознанные ссылки возвращаются как есть.
export function withErid(href: string, erid: string | null | undefined): string {
  if (!filled(erid)) return href
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return href
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return href
  url.searchParams.set('erid', erid.trim())
  return url.toString()
}
