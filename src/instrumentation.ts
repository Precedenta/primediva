// Выполняется один раз при запуске сервера Next.js (не при сборке).
// Поднимаем Payload сразу: в production он применяет новые миграции базы
// и запускает отложенную публикацию, не дожидаясь первого посетителя.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  if (process.env.NODE_ENV !== 'production') return

  const { getPayload } = await import('payload')
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })

  // Только staging: демо-данные на пустой базе (сид сам пропускает
  // непустую базу).
  if (process.env.SEED_ON_START === 'true') {
    const { seed } = await import('@/seed')
    await seed(payload)
  }
}
