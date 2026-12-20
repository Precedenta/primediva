// Своя вёрстка материала: что пропускается и что отбрасывается.
import { describe, expect, it } from 'vitest'

import {
  declarationProblem,
  parseInlineStyle,
  sanitizeCss,
  scopeSelector,
} from '@/lib/customLayout/css'
import { type LayoutNode, parseLayoutHtml, safeHref } from '@/lib/customLayout/html'
import { layoutReport } from '@/lib/customLayout/report'

const tags = (nodes: LayoutNode[]): string[] =>
  nodes.flatMap((n) =>
    n.kind === 'text' ? [] : n.kind === 'pd' ? [n.tag] : [n.tag, ...tags(n.children)],
  )

describe('HTML: разрешённое проходит', () => {
  it('разметка, классы, эффекты, метки', () => {
    const { nodes, problems, mediaIds, blockRefs } = parseLayoutHtml(`
      <section class="hero" data-scroll>
        <pd-media id="12" size="landscape" priority="true" class="hero-img"></pd-media>
        <pd-title class="t"></pd-title>
        <div data-reveal="fade" style="--d: 200ms; color: var(--color-accent)">
          <pd-block n="1" variant="bare"></pd-block>
          <pd-blocks from="2" to="4"></pd-blocks>
        </div>
        <a href="https://example.com/x" target="_blank">ссылка</a>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0L10 10" stroke-width="1"/></svg>
      </section>`)
    expect(problems).toEqual([])
    expect(tags(nodes)).toEqual(
      expect.arrayContaining([
        'section',
        'pd-media',
        'pd-title',
        'pd-block',
        'pd-blocks',
        'a',
        'svg',
        'path',
      ]),
    )
    expect(mediaIds).toEqual([12])
    expect(blockRefs).toEqual([{ n: 1 }, { from: 2, to: 4 }])
    const svg = JSON.stringify(nodes)
    expect(svg).toContain('"viewBox"')
    expect(svg).toContain('"strokeWidth"')
    expect(svg).toContain('"--d":"200ms"')
  })
})

describe('HTML: опасное отбрасывается', () => {
  const check = (html: string, expected: string) => {
    const { nodes, problems } = parseLayoutHtml(html)
    expect(problems.join('\n')).toContain(expected)
    return JSON.stringify(nodes)
  }

  it('скрипты, обработчики, iframe, img, style', () => {
    expect(check('<script>alert(1)</script><p>ok</p>', '<script>')).not.toContain('alert')
    expect(check('<div onclick="alert(1)">x</div>', 'обработчики')).not.toContain('onclick')
    expect(check('<div ONMOUSEOVER="x()">x</div>', 'обработчики')).not.toContain('x()')
    expect(check('<iframe src="https://evil.example"></iframe>', 'pd-video')).not.toContain('evil')
    expect(check('<img src="https://tracker.example/p.gif">', 'pd-media')).not.toContain('tracker')
    expect(check('<style>body{display:none}</style>', 'поле CSS')).not.toContain('display')
    expect(check('<svg><script>alert(1)</script></svg>', '<script>')).not.toContain('alert')
    expect(
      check('<svg><foreignObject><p>x</p></foreignObject></svg>', 'такой элемент'),
    ).not.toContain('foreignobject')
    expect(check('<form action="https://evil"><p>x</p></form>', 'такой элемент')).not.toContain(
      'evil',
    )
  })

  it('опасные ссылки', () => {
    expect(check('<a href="javascript:alert(1)">x</a>', 'ссылка')).not.toContain('javascript')
    expect(check('<a href="  JaVaScRiPt:alert(1)">x</a>', 'ссылка')).not.toContain('alert')
    expect(check('<a href="data:text/html,<script>">x</a>', 'ссылка')).not.toContain('data:')
    expect(check('<a href="//evil.example">x</a>', 'ссылка')).not.toContain('evil')
    expect(safeHref('/stil/statya')).toBe('/stil/statya')
    expect(safeHref('#chapter-2')).toBe('#chapter-2')
    expect(safeHref('mailto:ad@primediva.ru')).toBe('mailto:ad@primediva.ru')
  })

  it('внешние адреса в style, чужие атрибуты, занятые id', () => {
    expect(check('<div style="background:url(https://evil/x.png)">x</div>', 'url()')).not.toContain(
      'evil',
    )
    expect(
      check('<div style="background:\\75 rl(https://evil/x.png)">x</div>', 'url()'),
    ).not.toContain('evil')
    expect(check('<p srcset="x">x</p>', 'такой атрибут')).not.toContain('srcset')
    expect(check('<div id="main">x</div>', 'id')).not.toContain('"main"')
  })

  it('метки: без номера блока или фото, с содержимым', () => {
    check('<pd-block></pd-block>', 'нужен n')
    check('<pd-media></pd-media>', 'нужен id')
    check('<pd-blocks from="5" to="2"></pd-blocks>', 'to меньше from')
    check('<pd-lead>Свой текст вместо лида</pd-lead>', 'внутрь меток ничего не пишут')
    check('<pd-title as="script"></pd-title>', 'можно h1')
  })

  it('свой текст считается - чтобы заметить перепечатанный текст редакции', () => {
    expect(parseLayoutHtml('<p>Глава первая</p><pd-block n="1"></pd-block>').ownTextChars).toBe(11)
  })
})

describe('CSS', () => {
  it('всё - внутри вёрстки', () => {
    const { css, problems } = sanitizeCss(`
      body { background: #000 }
      :root { --gold: #c9a45c }
      .hero, h1 > span { color: var(--gold) }
      html .x { margin: 0 }
      @media (min-width: 768px) { .hero { padding: 4rem } }
      .card { &:hover { scale: 1.02 } }`)
    expect(problems).toEqual([])
    expect(css).toContain('.pd-layout {')
    expect(css).toContain('.pd-layout .hero, .pd-layout h1 > span')
    expect(css).toContain('.pd-layout .x')
    expect(css).toMatch(/@media \(min-width: 768px\) \{\s*\.pd-layout \.hero/)
    expect(css).toContain('&:hover')
    expect(css).not.toMatch(/(^|\s)body\s*\{/)
  })

  it('нельзя выйти из правила и закрыть тег style', () => {
    const { css } = sanitizeCss('.a { color: red } } body { display: none } .b { color: blue }')
    expect(css).not.toMatch(/(^|[\s}])body\s*\{/)
    const { css: closed } = sanitizeCss(
      '.a::after { content: "</style><script>alert(1)</script>" }',
    )
    expect(closed).not.toContain('</style>')
  })

  it('внешние адреса и загрузки - отбрасываются', () => {
    for (const bad of [
      '@import url(https://evil/x.css);',
      '@font-face { font-family: X; src: url(https://evil/f.woff2) }',
      '.a { background: url(https://evil/x.png) }',
      '.a { background: url("//evil/x.png") }',
      '.a { background: image-set("https://evil/x.png" 1x) }',
      '.a { background: \\75 rl(https://evil/x.png) }',
      '.a { cursor: url(https://evil/c.cur), auto }',
      '.a { behavior: url(x.htc) }',
      '.a { width: expression(alert(1)) }',
    ]) {
      const { css, problems } = sanitizeCss(bad)
      expect(problems.length, bad).toBeGreaterThan(0)
      expect(css, bad).not.toContain('evil')
      expect(css, bad).not.toContain('expression')
    }
  })

  it('фото из медиатеки по url() - можно', () => {
    expect(declarationProblem('background-image', 'url(/api/media/file/paris-1.webp)')).toBeNull()
    expect(declarationProblem('background-image', 'url("/api/media/file/paris-1.webp")')).toBeNull()
    expect(declarationProblem('background-image', 'url(/api/media/file/../../x)')).not.toBeNull()
  })

  it('анимации получают приставку, сайт не задевают', () => {
    const { css } = sanitizeCss(
      '@keyframes word-in { from { opacity: 0 } to { opacity: 1 } } .a { animation: word-in 1s ease }',
    )
    expect(css).toContain('@keyframes pd-word-in')
    expect(css).toContain('animation: pd-word-in 1s ease')
  })

  it('селекторы', () => {
    expect(scopeSelector('body')).toBe('.pd-layout')
    expect(scopeSelector('html body .x')).toBe('.pd-layout .x')
    expect(scopeSelector(':root')).toBe('.pd-layout')
    expect(scopeSelector('body.dark .x')).toBe('.pd-layout.dark .x')
    expect(scopeSelector('.hero img')).toBe('.pd-layout .hero img')
  })

  it('атрибут style - в объект React', () => {
    expect(parseInlineStyle('--d: 200ms; background-color: red; -webkit-mask: none').style).toEqual(
      {
        '--d': '200ms',
        backgroundColor: 'red',
        WebkitMask: 'none',
      },
    )
    expect(parseInlineStyle('color: red } body { display: none').problems.length).toBeGreaterThan(0)
  })
})

describe('пример из демо-данных', () => {
  it('проходит проверку целиком', async () => {
    const { demoLayout } = await import('@/seed/customLayoutDemo')
    const { html, css } = demoLayout({ cover: 1, side: 2, strip: [3, 4, 5, 6] })
    const parsed = parseLayoutHtml(html)
    expect(parsed.problems).toEqual([])
    expect(parsed.ownTextChars).toBeLessThan(40)
    expect(parsed.blockRefs).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }])
    expect(sanitizeCss(css).problems).toEqual([])
  })
})

describe('отчёт о вёрстке', () => {
  const blocks = [
    { id: 'a1', blockType: 'text' },
    { id: 'b2', blockType: 'quote' },
    { id: 'c3', blockType: 'text' },
  ]

  it('верная вёрстка: блоки на местах, фото есть', () => {
    const report = layoutReport(
      '<pd-block id="b2"></pd-block><pd-media id="12345"></pd-media><pd-blocks from="3"></pd-blocks><pd-block n="1"></pd-block>',
      '.a { color: red }',
      blocks,
      new Set([12345]),
    )
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(report.placedBlocks).toEqual([1, 2, 3])
    expect(report.mediaIds).toEqual([12345])
  })

  it('чужие блоки и фото - ошибки, пропущенные блоки - замечание', () => {
    const report = layoutReport(
      '<pd-block n="7"></pd-block><pd-block id="zz"></pd-block><pd-media id="5"></pd-media><pd-block n="1"></pd-block>',
      '@font-face { font-family: x }',
      blocks,
      new Set(),
    )
    expect(report.errors.join('\n')).toContain('pd-block n="7"')
    expect(report.errors.join('\n')).toContain('pd-block id="zz"')
    expect(report.errors.join('\n')).toContain('pd-media id="5"')
    expect(report.errors.some((e) => e.startsWith('CSS:'))).toBe(true)
    expect(report.warnings.join('\n')).toContain('Блоки 2, 3')
  })

  it('пустой HTML - ошибка', () => {
    expect(layoutReport('  ', '', blocks, new Set()).errors).toContain(
      'HTML пустой - страница будет пустой.',
    )
  })
})
