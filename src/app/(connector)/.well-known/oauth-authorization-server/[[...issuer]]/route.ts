// Где и как чат входит на сайт (RFC 8414): /.well-known/oauth-authorization-server
import { json, preflight } from '@/connector/http'
import { authorizationServerMetadata } from '@/connector/metadata'

export const dynamic = 'force-dynamic'

export const GET = () =>
  json(authorizationServerMetadata(), { headers: { 'Cache-Control': 'public, max-age=300' } })
export const OPTIONS = preflight
