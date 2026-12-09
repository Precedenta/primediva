// Описание коннектора для чатов (RFC 9728): /.well-known/oauth-protected-resource[/mcp]
import { json, preflight } from '@/connector/http'
import { protectedResourceMetadata } from '@/connector/metadata'

export const dynamic = 'force-dynamic'

export const GET = () =>
  json(protectedResourceMetadata(), { headers: { 'Cache-Control': 'public, max-age=300' } })
export const OPTIONS = preflight
