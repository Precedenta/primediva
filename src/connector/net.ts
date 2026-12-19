// Запросы сервера в интернет по ссылкам из чата (фото, проверка ссылок в
// черновике). Только в интернет: не на сам сервер, не во внутреннюю сеть,
// не в служебные адреса. Иначе чат (или чужая ссылка) мог бы заставить
// сервер прочитать то, что снаружи не видно. Адрес проверяется после DNS,
// на каждой переадресации заново.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import http, { type IncomingMessage } from 'node:http'
import https from 'node:https'
import type { LookupFunction } from 'node:net'
import { BlockList, isIP } from 'node:net'

// Ошибка с сообщением для чата (по-русски, без технических подробностей).
export class SafeNetError extends Error {}

// Только для тестов: разрешить адреса внутри сети (тестовый сервер на
// localhost) и http. В работе сайта всегда false.
export const _internal_outbound = { allowPrivate: false }

const blocked = new BlockList()
const V4: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]
const V6: [string, number][] = [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
]
// Адреса вида ::ffff:127.0.0.1 BlockList сам сверяет с правилами IPv4.
for (const [net, prefix] of V4) blocked.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of V6) blocked.addSubnet(net, prefix, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  if (family === 6) return !blocked.check(address, 'ipv6')
  return false
}

export const BLOCKED_HOST =
  'Эта ссылка ведёт не в интернет (внутренний адрес). Нужна обычная ссылка.'

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4)
    const list = addresses as unknown as LookupAddress[]
    if (
      list.length === 0 ||
      (!_internal_outbound.allowPrivate && list.some((a) => !isPublicAddress(a.address)))
    ) {
      return callback(new SafeNetError(BLOCKED_HOST), '', 4)
    }
    if (options.all) return (callback as (e: null, a: LookupAddress[]) => void)(null, list)
    callback(null, list[0].address, list[0].family)
  })
}

// Ссылка годится: https (http - только если allowHttp), без логина, не на внутренний адрес (если адрес
// записан цифрами - DNS не спрашивается, поэтому проверяем здесь).
export function checkPublicUrl(url: URL, { allowHttp = false }: { allowHttp?: boolean } = {}) {
  const local = _internal_outbound.allowPrivate
  if (url.protocol !== 'https:' && !((local || allowHttp) && url.protocol === 'http:'))
    throw new SafeNetError('Нужна ссылка, которая начинается с https://')
  if (url.username || url.password)
    throw new SafeNetError('Ссылка с логином и паролем не подходит.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && !local && !isPublicAddress(host)) throw new SafeNetError(BLOCKED_HOST)
}

// Один запрос без переадресаций (их обрабатывает вызывающий, проверяя
// каждый новый адрес через checkPublicUrl). Ответ не распаковывается.
export function outboundGet(
  url: URL,
  options: { signal: AbortSignal; accept?: string; method?: 'GET' | 'HEAD' },
): Promise<IncomingMessage> {
  const client = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = client.request(
      url,
      {
        method: options.method ?? 'GET',
        lookup: safeLookup,
        signal: options.signal,
        headers: {
          'User-Agent': 'PRIME DIVA',
          Accept: options.accept ?? '*/*',
          'Accept-Encoding': 'identity',
        },
      },
      resolve,
    )
    req.on('error', reject)
    req.end()
  })
}
