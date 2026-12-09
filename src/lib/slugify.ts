// Адрес страницы (slug) из русского заголовка: транслитерация + дефисы.
// "Декабрь 2026" -> "dekabr-2026".

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
}

export const SLUG_MAX_LENGTH = 80

export function slugify(input: string): string {
  const transliterated = Array.from(input.toLowerCase())
    .map((ch) => CYRILLIC[ch] ?? ch)
    .join('')
    // убрать диакритику у латиницы: café -> cafe
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')

  return transliterated
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '')
}

// Адреса, которые заняты разделами сайта: рубрика или страница с таким
// slug перекрыла бы их (все они живут на первом уровне: /<slug>).
export const RESERVED_SLUGS = [
  'admin',
  'api',
  'issues',
  'people',
  'search',
  'preview',
  'next',
  '_next',
  'media',
  'sitemap',
  'robots',
  'favicon',
  'healthz',
  'mcp',
  'oauth',
] as const

export function isReservedSlug(slug: string): boolean {
  return (RESERVED_SLUGS as readonly string[]).includes(slug)
}
