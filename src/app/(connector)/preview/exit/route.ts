// Выйти из предпросмотра черновиков и вернуться на ту же страницу.
import { draftMode } from 'next/headers'
import { redirect } from 'next/navigation'

import { safePath } from '@/connector/preview'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  ;(await draftMode()).disable()
  redirect(safePath(new URL(request.url).searchParams.get('path')) ?? '/')
}
