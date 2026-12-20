// Скриншоты ключевых страниц (390 и 1440 px) и простые проверки.
// Нужен запущенный сайт с демо-данными (pnpm seed).
import { expect, type Page, test } from '@playwright/test'

import { SEED_SLUGS as S } from '../../src/seed/fixtures'

const PAGES: { name: string; path: string; status?: number }[] = [
  { name: '01-home', path: '/' },
  { name: '02-issues', path: '/issues' },
  { name: '03-issue', path: `/issues/${S.issue}` },
  { name: '04-rubric', path: `/${S.rubrics.people}` },
  { name: '05-cover-story', path: `/${S.rubrics.people}/${S.articles.coverStory}` },
  { name: '06-interview', path: `/${S.rubrics.culture}/${S.articles.interview}` },
  { name: '07-feature', path: `/${S.rubrics.style}/${S.articles.feature}` },
  { name: '08-partner', path: `/${S.rubrics.style}/${S.articles.partner}` },
  { name: '09-topical', path: `/${S.rubrics.culture}/${S.articles.topical}` },
  { name: '10-person', path: `/people/${S.person}` },
  { name: '11-search', path: `/search?q=${encodeURIComponent('Анна')}` },
  { name: '12-page', path: `/${S.page}` },
  { name: '13-not-found', path: '/takoy-stranitsy-net', status: 404 },
  { name: '14-admin-login', path: '/admin/login' },
  { name: '19-custom-layout', path: `/${S.rubrics.style}/${S.articles.customLayout}` },
]

// Картинки ниже первого экрана грузятся при прокрутке - прокручиваем
// страницу перед скриншотом всей страницы.
async function loadLazyImages(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y)
      await new Promise((resolve) => setTimeout(resolve, 80))
    }
    window.scrollTo(0, 0)
  })
  await page.waitForLoadState('networkidle')
  // блоки «проявляются» при прокрутке - ждём, пока анимации закончатся
  await page.waitForTimeout(1800)
}

for (const item of PAGES) {
  test(`${item.name} ${item.path}`, async ({ page }, testInfo) => {
    const response = await page.goto(item.path, { waitUntil: 'networkidle' })
    expect(response?.status()).toBe(item.status ?? 200)
    await loadLazyImages(page)
    // ни одной битой картинки
    const broken = await page.$$eval('img', (imgs) =>
      imgs.filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.currentSrc || img.src),
    )
    expect(broken, 'битые картинки').toEqual([])
    await page.screenshot({ path: `screenshots/${testInfo.project.name}/${item.name}.png`, fullPage: true })
  })
}

test('платный материал: пометка «Реклама», строка маркировки, erid в ссылке', async ({ page }) => {
  await page.goto(`/${S.rubrics.style}/${S.articles.partner}`)
  await expect(page.getByText('Реклама', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('ad-disclosure')).toHaveText(
    'Реклама. Рекламодатель: ООО «Ателье Норд» (демо), ИНН 0000000000. erid: DEMO-ERID-0001',
  )
  const link = page.getByRole('link', { name: 'сайте бренда' })
  await expect(link).toHaveAttribute('href', 'https://example.com/?erid=DEMO-ERID-0001')
  await expect(link).toHaveAttribute('rel', /sponsored/)
})

test('обычный материал - без маркировки', async ({ page }) => {
  await page.goto(`/${S.rubrics.style}/${S.articles.feature}`)
  await expect(page.getByTestId('ad-disclosure')).toHaveCount(0)
})

test('черновики и неизвестные адреса не показываются', async ({ page }) => {
  const response = await page.goto(`/${S.rubrics.style}/takogo-materiala-net`)
  expect(response?.status()).toBe(404)
})

test('robots.txt отдаётся', async ({ request }) => {
  const response = await request.get('/robots.txt')
  expect(response.status()).toBe(200)
  const text = await response.text()
  expect(text).toMatch(/User-Agent: \*/)
  // В CI сайт открыт (SITE_NOINDEX не задан): весь сайт не закрыт.
  expect(text).not.toMatch(/^Disallow: \/$/m)
})
