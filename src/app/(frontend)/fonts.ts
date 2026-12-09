// Шрифты лежат в проекте (src/fonts) и отдаются с нашего сервера:
// никаких внешних сервисов (CLAUDE.md). Лицензия SIL OFL 1.1 - рядом с файлами.
//
// Cormorant Garamond - заголовки и текст материалов, Manrope - подписи и меню.
// Для каждого шрифта два файла: кириллица и латиница. Браузер скачивает
// только тот, чьи буквы есть на странице (unicode-range).
import localFont from 'next/font/local'

// Next.js требует, чтобы настройки шрифтов были записаны прямо в вызове
// (без переменных), поэтому диапазоны букв повторяются.

export const serifCyrillic = localFont({
  src: [
    {
      path: '../../fonts/cormorant-garamond-cyrillic-wght-normal.woff2',
      weight: '300 700',
      style: 'normal',
    },
    {
      path: '../../fonts/cormorant-garamond-cyrillic-wght-italic.woff2',
      weight: '300 700',
      style: 'italic',
    },
  ],
  variable: '--font-serif-cyr',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
})

export const serifLatin = localFont({
  src: [
    {
      path: '../../fonts/cormorant-garamond-latin-wght-normal.woff2',
      weight: '300 700',
      style: 'normal',
    },
    {
      path: '../../fonts/cormorant-garamond-latin-wght-italic.woff2',
      weight: '300 700',
      style: 'italic',
    },
  ],
  variable: '--font-serif-lat',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
})

export const sansCyrillic = localFont({
  src: [
    { path: '../../fonts/manrope-cyrillic-wght-normal.woff2', weight: '200 800', style: 'normal' },
  ],
  variable: '--font-sans-cyr',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
})

export const sansLatin = localFont({
  src: [
    { path: '../../fonts/manrope-latin-wght-normal.woff2', weight: '200 800', style: 'normal' },
  ],
  variable: '--font-sans-lat',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
})

export const fontVariables = [serifCyrillic, serifLatin, sansCyrillic, sansLatin]
  .map((f) => f.variable)
  .join(' ')
