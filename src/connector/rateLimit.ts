// Простое ограничение частоты запросов в памяти процесса: защищает вход
// чатов от перебора и от засорения базы регистрациями.

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()

export function rateLimited(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now()
  // старые записи убираем, чтобы память не росла
  if (buckets.size > 10_000) {
    for (const [k, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(k)
  }
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
    return false
  }
  bucket.count += 1
  return bucket.count > limit
}

// Адрес посетителя: сайт стоит за Caddy, он передаёт его в X-Forwarded-For.
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  return forwarded?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'unknown'
}

export function resetRateLimits() {
  buckets.clear()
}
