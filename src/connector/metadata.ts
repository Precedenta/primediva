// Описания для чатов: где вход и что умеет сервер (RFC 9728 и RFC 8414).
import { mcpResource, SCOPES_SUPPORTED, siteOrigin } from './config'

export function protectedResourceMetadata() {
  return {
    resource: mcpResource(),
    authorization_servers: [siteOrigin()],
    scopes_supported: SCOPES_SUPPORTED,
    bearer_methods_supported: ['header'],
    resource_name: 'PRIME DIVA',
    resource_documentation: `${siteOrigin()}/admin`,
  }
}

export function authorizationServerMetadata() {
  const origin = siteOrigin()
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: SCOPES_SUPPORTED,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/admin`,
  }
}

// Адрес описания ресурса - его чат получает в ответе 401.
export const protectedResourceMetadataUrl = () =>
  `${siteOrigin()}/.well-known/oauth-protected-resource/mcp`
