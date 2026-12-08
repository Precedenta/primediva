import config from '@payload-config'
import { getPayload } from 'payload'

export const dynamic = 'force-dynamic'

// Проверка здоровья для деплоя и Docker: приложение отвечает и видит базу.
export async function GET() {
  try {
    const payload = await getPayload({ config })
    await payload.count({ collection: 'rubrics' })
    return Response.json({ ok: true })
  } catch {
    return Response.json({ ok: false }, { status: 503 })
  }
}
