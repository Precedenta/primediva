// Адреса демо-данных: их используют сид и проверки скриншотами.
export const SEED_SLUGS = {
  rubrics: { people: 'lyudi', style: 'stil', culture: 'kultura' },
  issue: 'dekabr-2026',
  person: 'anna-severova',
  page: 'o-zhurnale',
  articles: {
    coverStory: 'anna-severova-uspekh-eto-vremya-na-sebya',
    interview: 'mariya-lebedeva-o-stsene-i-tishine',
    feature: 'tikhaya-roskosh-desyat-veshchey',
    partner: 'zima-v-gorode-kapsulnyy-garderob',
    topical: 'chto-obsuzhdayut-etoy-zimoy',
    chef: 'ilya-gromov-restoran-v-parizhe',
    // своя вёрстка (HTML и CSS, как её пишет агент из чата)
    customLayout: 'parizh-v-dekabre',
  },
} as const
