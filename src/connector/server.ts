// MCP-сервер коннектора: набор инструментов, которые чат вызывает от
// имени вошедшего сотрудника. Права - как у сотрудника в админке
// (overrideAccess: false), но без пользователей и настроек сайта.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Payload } from 'payload'

import { ARTICLE_TYPES } from '@/collections/Articles'

import { siteOrigin } from './config'
import { SERVER_INSTRUCTIONS } from './instructions'
import type { ConnectorUser } from './oauth'
import { run, type ToolContext } from './refs'
import { ARTICLE_BLOCKS, registerArticleTools } from './tools/articles'
import { registerDirectoryTools } from './tools/directory'
import { registerIssueAndPageTools } from './tools/issues'
import { registerLayoutTools } from './tools/layout'
import { registerLifecycleTools } from './tools/lifecycle'
import { registerMediaTools } from './tools/media'
import { registerVersionTools } from './tools/versions'

export const SERVER_INFO = { name: 'primediva', title: 'PRIME DIVA', version: '1.0.0' }

function registerOverview(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    'site_overview',
    {
      title: 'Обзор сайта',
      description:
        'С чего начать: кто подключён, рубрики, последние номера, сколько материалов в черновиках и на сайте, типы материалов и блоков.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () =>
      run(async () => {
        const asUser = { user: ctx.user, overrideAccess: false } as const
        const [rubrics, issues, published, all, trash] = await Promise.all([
          ctx.payload.find({
            collection: 'rubrics',
            sort: 'order',
            limit: 100,
            depth: 0,
            ...asUser,
          }),
          ctx.payload.find({
            collection: 'issues',
            sort: '-number',
            limit: 6,
            depth: 0,
            draft: true,
            ...asUser,
          }),
          ctx.payload.count({
            collection: 'articles',
            where: { _status: { equals: 'published' } },
            ...asUser,
          }),
          ctx.payload.count({ collection: 'articles', ...asUser }),
          ctx.payload.count({
            collection: 'articles',
            where: { deletedAt: { exists: true } },
            trash: true,
            ...asUser,
          }),
        ])
        return {
          site: ctx.origin,
          admin: `${ctx.origin}/admin`,
          you: { name: ctx.user.name ?? null, email: ctx.user.email, role: ctx.user.role },
          rubrics: rubrics.docs.map((r) => ({ id: r.id, title: r.title, slug: r.slug })),
          latest_issues: issues.docs.map((i) => ({
            id: i.id,
            number: i.number,
            title: i.title,
            slug: i.slug,
          })),
          articles: {
            on_site: published.totalDocs,
            drafts: all.totalDocs - published.totalDocs,
            in_trash: trash.totalDocs,
          },
          article_types: ARTICLE_TYPES.map((t) => ({ value: t.value, label: t.label })),
          content_blocks: ARTICLE_BLOCKS,
        }
      }),
  )
}

export function createMcpServer(payload: Payload, user: ConnectorUser) {
  const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS })
  const ctx: ToolContext = { payload, user, origin: siteOrigin() }
  registerOverview(server, ctx)
  registerArticleTools(server, ctx)
  registerIssueAndPageTools(server, ctx)
  registerDirectoryTools(server, ctx)
  registerMediaTools(server, ctx)
  registerLifecycleTools(server, ctx)
  registerVersionTools(server, ctx)
  registerLayoutTools(server, ctx)
  return server
}
