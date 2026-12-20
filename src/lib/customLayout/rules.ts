// Своя вёрстка материала (решение владельца, декабрь 2026): агент из чата
// пишет HTML и CSS страницы. Здесь - что разрешено. Всё прочее сайт
// отбрасывает при показе, а при сохранении из чата - отклоняет с понятной
// ошибкой.
//
// Главные запреты и почему:
// - без JavaScript: агент читает чужие сайты, и спрятанная там инструкция
//   могла бы заставить его вставить скрипт, ворующий вход в админку;
// - без внешних адресов (картинки, шрифты, стили): читатели не должны
//   ходить на чужие серверы (CLAUDE.md, «Данные и право»);
// - тексты редакции не перепечатываются: их ставят метки <pd-block>,
//   и сайт выводит текст как есть.

export const LIMITS = {
  htmlChars: 200_000,
  cssChars: 100_000,
  nodes: 4000,
  depth: 40,
  // столько своего текста в вёрстке (вне меток) - уже повод проверить,
  // не перепечатан ли текст редакции
  ownTextChars: 800,
  problems: 30,
}

// Обычные элементы HTML.
export const HTML_TAGS = new Set([
  'div',
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'figure',
  'figcaption',
  'p',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'cite',
  'q',
  'em',
  'strong',
  'b',
  'i',
  'u',
  's',
  'small',
  'mark',
  'sup',
  'sub',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'a',
  'time',
  'abbr',
])

export const VOID_TAGS = new Set(['br', 'hr'])

// Простая векторная графика для украшений: линии, круги, фигуры.
export const SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'line',
  'rect',
  'polyline',
  'polygon',
])

// Атрибуты SVG и их имена в React.
export const SVG_ATTRS: Record<string, string> = {
  viewbox: 'viewBox',
  width: 'width',
  height: 'height',
  fill: 'fill',
  stroke: 'stroke',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'stroke-opacity': 'strokeOpacity',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  opacity: 'opacity',
  transform: 'transform',
  preserveaspectratio: 'preserveAspectRatio',
  'vector-effect': 'vectorEffect',
  pathlength: 'pathLength',
  d: 'd',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  rx: 'rx',
  ry: 'ry',
  x: 'x',
  y: 'y',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  points: 'points',
}

// Атрибуты отдельных элементов (кроме общих: class, id, style, title, lang,
// dir, role, hidden, aria-*, data-*).
export const TAG_ATTRS: Record<string, string[]> = {
  a: ['href', 'target'],
  ol: ['start', 'reversed'],
  li: ['value'],
  time: ['datetime'],
}

export const GLOBAL_ATTRS = new Set([
  'class',
  'id',
  'style',
  'title',
  'lang',
  'dir',
  'role',
  'hidden',
])

// id, которые уже заняты страницей сайта.
export const RESERVED_IDS = new Set(['main', 'top', 'related'])

// Размеры фото из медиатеки (src/collections/Media.ts) и «original».
export const MEDIA_SIZES = ['small', 'medium', 'large', 'portrait', 'landscape', 'og', 'original']

// Метки сайта: на их место сайт ставит данные материала.
export const PD_TAGS: Record<string, { attrs: string[]; about: string }> = {
  'pd-title': {
    attrs: ['as', 'class'],
    about: 'Заголовок материала. as: h1 (по умолчанию), h2, h3, p, div.',
  },
  'pd-subtitle': {
    attrs: ['as', 'class'],
    about: 'Подзаголовок. as: p (по умолчанию), h2, h3, div, span.',
  },
  'pd-lead': { attrs: ['as', 'class'], about: 'Лид. as: p (по умолчанию), div, span.' },
  'pd-rubric': { attrs: ['as', 'class'], about: 'Название рубрики (ссылка на рубрику).' },
  'pd-type': { attrs: ['as', 'class'], about: 'Тип материала: «Интервью», «Главная история»…' },
  'pd-date': { attrs: ['as', 'class'], about: 'Дата публикации: «8 декабря 2026».' },
  'pd-reading-time': { attrs: ['as', 'class'], about: 'Время чтения: «7 минут чтения».' },
  'pd-block': {
    attrs: ['n', 'id', 'variant', 'class'],
    about:
      'Блок содержания: n - номер по порядку (с 1) или id блока. variant: styled (по умолчанию, оформление ' +
      'сайта) или bare (без оформления - стилизуйте сами по классам pd-text, pd-qa, pd-q, pd-a, pd-quote, ' +
      'pd-quote-author, pd-figure, pd-gallery, pd-caption, pd-photographer, pd-divider).',
  },
  'pd-blocks': {
    attrs: ['from', 'to', 'variant', 'class'],
    about: 'Несколько блоков подряд: from и to - номера (с 1, включительно); без to - до конца.',
  },
  'pd-media': {
    attrs: ['id', 'size', 'alt', 'sizes', 'priority', 'class'],
    about:
      'Фото из медиатеки по id. size: small, medium, large (по умолчанию), portrait (4:5), landscape (3:2), ' +
      'og, original. alt берётся из медиатеки (можно заменить). sizes - подсказка ширины для браузера ' +
      '(например «(min-width: 1024px) 50vw, 100vw»). priority="true" - для фото первого экрана. ' +
      'class ставится на <img>; точка фокуса применяется сама.',
  },
  'pd-video': {
    attrs: ['url', 'class'],
    about: 'Видео VK Видео, Rutube или YouTube по обычной ссылке. Грузится по нажатию.',
  },
  'pd-credits': {
    attrs: ['class'],
    about: 'Кредиты: «Фото - …, Стиль - …» (список dl с классами pd-credit-role / pd-credit-name).',
  },
  'pd-people': { attrs: ['class'], about: 'Герои материала - ссылки на их страницы.' },
}

// Метки-эффекты, которые оживляет сайт (src/components/fx/MotionLayer.tsx).
export const EFFECTS: Record<string, string> = {
  'data-reveal':
    'Появление при прокрутке: когда элемент входит в экран, ему ставится класс is-in. Готовые варианты: ' +
    'data-reveal="" (снизу), "fade", "image" (шторка для фото). Свои - через CSS: [data-reveal].is-in { … }. ' +
    'Задержка - CSS-переменная --d (например style="--d: 200ms").',
  'data-scroll':
    'Прогресс прокрутки элемента: CSS-переменная --progress от 0 (элемент ещё внизу) до 1 (ушёл вверх). ' +
    'Параллакс: transform: translateY(calc((var(--progress) - 0.5) * -80px)).',
  'data-depth':
    'Параллакс от мыши: элемент смещается на data-depth пикселей вслед за курсором (переменные --mx, --my от -1 до 1 на <html>).',
  'data-tilt': 'Наклон к курсору: переменные --rx и --ry (от -1 до 1) на самом элементе.',
  'data-magnetic': 'Притягивается к курсору: переменные --tx и --ty на элементе.',
  'data-cursor': 'Подпись в кольце курсора над элементом: data-cursor="Смотреть".',
}

export const PAGE_VARIABLES =
  'На <html> всегда есть --page-progress (0..1, прочитано страницы). Шрифты: var(--font-serif) ' +
  '(Cormorant Garamond), var(--font-sans) (Manrope) - других шрифтов нет. Цвета сайта: --color-paper, ' +
  '--color-sand, --color-ink, --color-ink-soft, --color-muted, --color-line, --color-accent, --color-blush. ' +
  'Плавность: --ease-lux, --ease-expo. Высота шапки: --header-h.'
