import type { Payload } from 'payload'

import { SEED_SLUGS as S } from './fixtures'
import { LANDSCAPE, PORTRAIT, placeholderJpeg } from './images'
import { demoLayout } from './customLayoutDemo'
import { doc, h2, p, pWithLink } from './richtext'

// Демо-данные для проверки структуры (TZ / START.md, шаг 4): один номер,
// 6 материалов разных типов, 3 рубрики. Люди, бренд и тексты вымышлены.
// Сид запускается только на пустой базе: существующие данные не трогает.

const DAY = 24 * 60 * 60 * 1000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString()

export async function seed(payload: Payload): Promise<void> {
  const { totalDocs } = await payload.count({ collection: 'rubrics' })
  if (totalDocs > 0) {
    payload.logger.info('Сид пропущен: в базе уже есть данные.')
    return
  }
  payload.logger.info('Сид: создаю демо-данные...')

  // --- фото ---
  const image = async (
    name: string,
    alt: string,
    shape: { width: number; height: number },
    colors: { from: string; to: string; figure?: string; variant?: number },
    photographer = 'Демо-фото',
  ) => {
    const data = await placeholderJpeg({ ...shape, ...colors })
    return payload.create({
      collection: 'media',
      data: { alt, photographer },
      file: { data, mimetype: 'image/jpeg', name: `${name}.jpg`, size: data.length },
    })
  }

  const cover = await image(
    'cover-dekabr',
    'Анна Северова на обложке декабрьского номера',
    PORTRAIT,
    {
      from: '#e9d8c4',
      to: '#b88a6a',
      variant: 1,
      figure: '#5b3b2c',
    },
  )
  const annaHero = await image('anna-hero', 'Анна Северова в своём офисе', LANDSCAPE, {
    from: '#d9c7b8',
    to: '#8a6f5e',
    variant: 2,
    figure: '#3d2a21',
  })
  const mariaHero = await image('maria-hero', 'Мария Лебедева за кулисами театра', LANDSCAPE, {
    from: '#2f2a3a',
    to: '#7a6c8f',
    variant: 3,
    figure: '#15121c',
  })
  const styleHero = await image(
    'style-hero',
    'Пальто, шарф и кожаная сумка на светлом фоне',
    LANDSCAPE,
    {
      from: '#efe9e1',
      to: '#c9bba9',
    },
  )
  const partnerHero = await image(
    'partner-hero',
    'Зимний образ из капсульной коллекции',
    LANDSCAPE,
    {
      from: '#dfe4e8',
      to: '#8d9aa5',
    },
  )
  const topicalHero = await image('topical-hero', 'Вечерний город зимой', LANDSCAPE, {
    from: '#1f2a36',
    to: '#56708a',
  })
  const chefHero = await image('chef-hero', 'Илья Громов на кухне своего ресторана', LANDSCAPE, {
    from: '#e7dccb',
    to: '#a4825a',
    variant: 4,
    figure: '#4a3420',
  })
  const gallery1 = await image('gallery-1', 'Анна Северова на прогулке', PORTRAIT, {
    from: '#f1e6da',
    to: '#c7a689',
    variant: 5,
    figure: '#6b4a37',
  })
  const gallery2 = await image('gallery-2', 'Анна Северова с книгой', PORTRAIT, {
    from: '#e4ddd5',
    to: '#9c8a7a',
    variant: 6,
    figure: '#4b3d33',
  })

  // --- рубрики, люди, бренд ---
  const rubric = async (title: string, slug: string, order: number, description: string) =>
    payload.create({ collection: 'rubrics', data: { title, slug, order, description } })

  const people = await rubric(
    'Люди',
    S.rubrics.people,
    1,
    'Истории тех, кто построил свою жизнь сам.',
  )
  const style = await rubric('Стиль', S.rubrics.style, 2, 'Мода, красота и вещи, которые остаются.')
  const culture = await rubric(
    'Культура',
    S.rubrics.culture,
    3,
    'Театр, кино, книги и то, что обсуждают сейчас.',
  )

  const anna = await payload.create({
    collection: 'people',
    data: {
      name: 'Анна Северова',
      slug: S.person,
      description: 'Основательница сети студий йоги. Вымышленная героиня демо-данных.',
      photo: gallery1.id,
      socials: [{ label: 'Telegram', url: 'https://t.me/' }],
    },
  })
  const maria = await payload.create({
    collection: 'people',
    data: {
      name: 'Мария Лебедева',
      slug: 'mariya-lebedeva',
      description: 'Актриса театра и кино. Вымышленная героиня демо-данных.',
    },
  })
  const ilya = await payload.create({
    collection: 'people',
    data: {
      name: 'Илья Громов',
      slug: 'ilya-gromov',
      description: 'Шеф-повар. Вымышленный герой демо-данных.',
    },
  })

  const brand = await payload.create({
    collection: 'brands',
    data: {
      name: 'Atelier Nord',
      website: 'https://example.com/',
      description: 'Вымышленный бренд верхней одежды для демо-данных.',
    },
  })

  // --- номер ---
  const issue = await payload.create({
    collection: 'issues',
    data: {
      title: 'Декабрь 2026',
      number: 1,
      slug: S.issue,
      releaseDate: '2026-12-01T09:00:00.000Z',
      cover: {
        image: cover.id,
        person: anna.id,
        lines: [
          { text: 'Анна Северова: «Успех - это время на себя»' },
          { text: 'Мария Лебедева о сцене и тишине' },
          { text: 'Тихая роскошь: 10 вещей вне моды' },
        ],
      },
      _status: 'published',
    },
  })

  // --- материалы ---
  await payload.create({
    collection: 'articles',
    data: {
      title: 'Анна Северова: «Успех - это когда есть время на себя»',
      subtitle: 'Главная героиня декабрьского номера',
      lead: 'Десять лет назад она открыла первую студию в съёмной квартире. Сегодня у неё сеть студий в пяти городах - и правило не работать по воскресеньям.',
      slug: S.articles.coverStory,
      type: 'cover_story',
      rubric: people.id,
      issue: issue.id,
      issueOrder: 1,
      people: [anna.id],
      heroImage: annaHero.id,
      publishedAt: daysAgo(1),
      content: [
        {
          blockType: 'text',
          body: doc(
            p(
              'Мы встречаемся в восемь утра: в это время Анна уже успела позаниматься и ответить на письма. Разговор - о деньгах, усталости и о том, почему она отказалась от инвесторов.',
            ),
          ),
        },
        {
          blockType: 'qa',
          question: 'С чего всё началось?',
          answer: doc(
            p(
              'С одной комнаты и восьми учениц. Я сама мыла пол после занятий и вела бухгалтерию по вечерам.',
            ),
          ),
        },
        {
          blockType: 'qa',
          question: 'Что было самым трудным в первые годы?',
          answer: doc(
            p(
              'Поверить, что я имею право брать деньги за то, что люблю. Это звучит смешно, но многие женщины через это проходят.',
            ),
          ),
        },
        {
          blockType: 'quote',
          text: 'Успех - это когда есть время на себя',
          author: 'Анна Северова',
        },
        {
          blockType: 'gallery',
          images: [
            { image: gallery1.id, caption: 'Утро начинается с прогулки' },
            { image: gallery2.id, caption: 'Любимое место в доме' },
          ],
        },
        {
          blockType: 'qa',
          question: 'Чему вы научились за десять лет?',
          answer: doc(
            p(
              'Говорить «нет». Это главный навык руководителя - и, кажется, вообще взрослого человека.',
            ),
          ),
        },
        { blockType: 'divider' },
        {
          blockType: 'text',
          body: doc(p('Полная версия интервью - в декабрьском номере PRIME DIVA.')),
        },
      ],
      credits: [
        { role: 'Текст', name: 'Редакция PRIME DIVA' },
        { role: 'Фото', name: 'Демо-фото' },
        { role: 'Стиль', name: 'Редакция PRIME DIVA' },
      ],
      _status: 'published',
    },
  })

  await payload.create({
    collection: 'articles',
    data: {
      title: 'Мария Лебедева: о сцене, тишине и первом большом гонораре',
      lead: 'Актриса - о том, как совмещать театр и кино и почему ей нужен день без телефона.',
      slug: S.articles.interview,
      type: 'interview',
      rubric: culture.id,
      issue: issue.id,
      issueOrder: 2,
      people: [maria.id],
      heroImage: mariaHero.id,
      publishedAt: daysAgo(2),
      content: [
        {
          blockType: 'qa',
          question: 'Вы помните свой первый выход на сцену?',
          answer: doc(
            p(
              'Помню только, что забыла дышать. Вышла, сказала реплику и поняла, что больше ничего не боюсь.',
            ),
          ),
        },
        {
          blockType: 'qa',
          question: 'На что вы потратили первый большой гонорар?',
          answer: doc(p('На квартиру для мамы. Это было самое взрослое решение в моей жизни.')),
        },
        {
          blockType: 'quote',
          text: 'Тишина - это тоже роль, её надо уметь играть',
          author: 'Мария Лебедева',
        },
      ],
      credits: [
        { role: 'Интервью', name: 'Редакция PRIME DIVA' },
        { role: 'Фото', name: 'Демо-фото' },
      ],
      _status: 'published',
    },
  })

  await payload.create({
    collection: 'articles',
    data: {
      title: 'Тихая роскошь: десять вещей, которые не выходят из моды',
      subtitle: 'Гардероб, который работает годами',
      lead: 'Без логотипов и громких трендов - вещи, которые выглядят дорого и через пять лет.',
      slug: S.articles.feature,
      type: 'feature',
      rubric: style.id,
      issue: issue.id,
      issueOrder: 3,
      heroImage: styleHero.id,
      publishedAt: daysAgo(3),
      content: [
        {
          blockType: 'text',
          body: doc(
            p(
              'Тихая роскошь - это не про цену, а про качество и посадку. Мы собрали вещи, которые стоит купить один раз.',
            ),
            h2('Пальто прямого кроя'),
            p(
              'Шерсть, спокойный цвет, плечо по фигуре. Такое пальто переживёт несколько сезонов и любые тренды.',
            ),
            h2('Белая рубашка'),
            p('Плотный хлопок и безупречный воротник - основа десятков образов.'),
          ),
        },
        { blockType: 'image', image: styleHero.id, caption: 'Базовый гардероб в спокойной гамме' },
      ],
      credits: [{ role: 'Текст', name: 'Редакция PRIME DIVA' }],
      _status: 'published',
    },
  })

  await payload.create({
    collection: 'articles',
    data: {
      title: 'Зима в городе: капсульный гардероб от Atelier Nord',
      lead: 'Пять вещей, из которых складывается вся зима.',
      slug: S.articles.partner,
      type: 'partner',
      rubric: style.id,
      issue: issue.id,
      issueOrder: 4,
      brands: [brand.id],
      heroImage: partnerHero.id,
      publishedAt: daysAgo(4),
      content: [
        {
          blockType: 'text',
          body: doc(
            p(
              'Капсульный гардероб экономит время по утрам и место в шкафу. Мы попросили стилистов собрать зимнюю капсулу из пяти вещей.',
            ),
            pWithLink('Коллекция представлена на ', 'сайте бренда', 'https://example.com/', '.'),
          ),
        },
      ],
      advertising: {
        isAd: true,
        advertiserName: 'ООО «Ателье Норд» (демо)',
        advertiserInn: '0000000000',
        erid: 'DEMO-ERID-0001',
      },
      _status: 'published',
    },
  })

  await payload.create({
    collection: 'articles',
    data: {
      title: 'Что обсуждают этой зимой: пять главных тем',
      lead: 'Коротко о том, о чём говорят за ужином и в чатах.',
      slug: S.articles.topical,
      type: 'topical',
      rubric: culture.id,
      heroImage: topicalHero.id,
      publishedAt: daysAgo(0),
      content: [
        {
          blockType: 'text',
          body: doc(
            p(
              'Злободневные материалы выходят вне номеров - этот материал не привязан к номеру журнала.',
            ),
            p('Здесь будет короткий обзор главных тем недели.'),
          ),
        },
      ],
      _status: 'published',
    },
  })

  await payload.create({
    collection: 'articles',
    data: {
      title: 'Илья Громов: как шеф из Казани открыл ресторан в Париже',
      lead: 'О риске, французской бюрократии и бабушкиных рецептах.',
      slug: S.articles.chef,
      type: 'interview',
      rubric: people.id,
      people: [ilya.id],
      heroImage: chefHero.id,
      publishedAt: daysAgo(5),
      content: [
        {
          blockType: 'qa',
          question: 'Почему именно Париж?',
          answer: doc(
            p('Потому что все говорили, что это невозможно. Мне было интересно проверить.'),
          ),
        },
      ],
      credits: [{ role: 'Интервью', name: 'Редакция PRIME DIVA' }],
      _status: 'published',
    },
  })

  // Своя вёрстка: так её пишет агент из чата. Тексты - в блоках, вёрстка
  // ставит их метками <pd-block>.
  await payload.create({
    collection: 'articles',
    data: {
      title: 'Париж в декабре',
      subtitle: 'Пример свободной вёрстки',
      lead: 'Город, который учит не торопиться: огни, витрины и долгие ужины.',
      slug: S.articles.customLayout,
      type: 'feature',
      rubric: style.id,
      heroImage: chefHero.id,
      publishedAt: daysAgo(8),
      layoutMode: 'custom',
      content: [
        {
          blockType: 'text',
          body: doc(
            p(
              'В декабре Париж становится тише, чем кажется по открыткам. Витрины на бульварах загораются к четырём часам, а кафе наполняются теми, кто никуда не спешит.',
            ),
            p('Это демо-текст: он показывает, как вёрстка ставит блоки редакции на свои места.'),
          ),
        },
        {
          blockType: 'text',
          body: doc(
            p(
              'Фото слева остаётся на месте, пока читается этот текст: так в журнале оформляют длинные разговоры и репортажи.',
            ),
            p(
              'Сайт сам подставляет текст блока - вёрстка меняет только оформление, но не слова редакции.',
            ),
          ),
        },
        { blockType: 'quote', text: 'Париж учит не торопиться.', author: 'Героиня демо-материала' },
        {
          blockType: 'text',
          body: doc(
            p(
              'Лента образов выше прокручивается вбок - на телефоне пальцем, на компьютере колесом.',
            ),
          ),
        },
      ],
      customLayout: demoLayout({
        cover: chefHero.id,
        side: gallery1.id,
        strip: [gallery2.id, styleHero.id, gallery1.id, annaHero.id],
      }),
      credits: [
        { role: 'Текст', name: 'Редакция PRIME DIVA' },
        { role: 'Фото', name: 'Демо-фото' },
      ],
      _status: 'published',
    },
  })

  // --- страница и настройки ---
  const about = await payload.create({
    collection: 'pages',
    data: {
      title: 'О журнале',
      slug: S.page,
      content: [
        {
          blockType: 'text',
          body: doc(
            p('PRIME DIVA - журнал о людях, успехе и красивой жизни.'),
            p(
              'Сейчас на сайте демо-данные: они нужны, чтобы проверить структуру. Тексты, люди и бренды вымышлены.',
            ),
          ),
        },
      ],
      _status: 'published',
    },
  })

  await payload.updateGlobal({
    slug: 'site-settings',
    data: { siteName: 'PRIME DIVA', tagline: 'Журнал о людях, успехе и красивой жизни' },
  })
  await payload.updateGlobal({
    slug: 'navigation',
    data: {
      items: [
        { label: 'Люди', kind: 'rubric', rubric: people.id },
        { label: 'Стиль', kind: 'rubric', rubric: style.id },
        { label: 'Культура', kind: 'rubric', rubric: culture.id },
        { label: 'Номера', kind: 'url', url: '/issues' },
      ],
    },
  })
  await payload.updateGlobal({
    slug: 'footer',
    data: {
      links: [{ label: 'О журнале', kind: 'page', page: about.id }],
      note: '© PRIME DIVA, 2026. Демо-данные.',
    },
  })

  // Администратор для staging - только если заданы переменные окружения.
  const email = process.env.SEED_ADMIN_EMAIL
  const password = process.env.SEED_ADMIN_PASSWORD
  if (email && password) {
    await payload.create({
      collection: 'users',
      data: { email, password, name: 'Администратор', role: 'admin' },
    })
    payload.logger.info(`Сид: создан администратор ${email}`)
  }

  payload.logger.info('Сид: готово.')
}
