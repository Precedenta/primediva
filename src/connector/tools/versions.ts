// История версий и отложенная публикация.
// Возврат версии - это сохранение её данных новым черновиком: на сайт оно попадает только
// после publish. Отложенная публикация - задача Payload (schedulePublish),
// её выполняет сайт раз в минуту от имени того же сотрудника; правило
// маркировки рекламы действует и для неё.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Where } from 'payload'
import { z } from 'zod'

import { getAdMarkingErrors } from '@/lib/adMarking'
import { formatDateTime } from '@/lib/format'
import type { Article, Issue, Page } from '@/payload-types'

import {
  COLLECTION_LABELS,
  DRAFT_COLLECTIONS,
  type DraftCollection,
  resolveId,
  run,
  type ToolContext,
} from '../refs'

const ref = z.union([z.number().int().positive(), z.string().min(1)])

// Отложенная публикация включена у материалов и номеров (у страниц - нет).
export const SCHEDULE_COLLECTIONS = ['articles', 'issues'] as const
type ScheduleCollection = (typeof SCHEDULE_COLLECTIONS)[number]

const MAX_AHEAD_DAYS = 366
const TASK = 'schedulePublish'

const titleOf = (doc: { title?: string | null; id: number }) => doc.title ?? `#${doc.id}`
const when = (date: string | Date) => `${formatDateTime(date)} (МСК)`

// Время от чата: ISO 8601. Без пояса - считаем московским (UTC+3, без
// перехода на летнее время).
export function parseMoscowTime(value: string, now = Date.now()): Date {
  const match =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:\d{2})?$/.exec(
      value.trim(),
    )
  const date = match ? new Date(`${match[1]}T${match[2]}${match[3] ?? '+03:00'}`) : null
  if (!date || Number.isNaN(date.getTime()))
    throw new Error('Не понял время. Нужно так: 2026-12-24T10:00 (по Москве).')
  if (date.getTime() < now + 60_000)
    throw new Error('Время уже прошло (или наступит меньше чем через минуту).')
  if (date.getTime() > now + MAX_AHEAD_DAYS * 24 * 60 * 60 * 1000)
    throw new Error('Можно запланировать не дальше чем на год вперёд.')
  return date
}

type Job = {
  id: number | string
  waitUntil?: string | null
  input?: { type?: string; doc?: { relationTo?: string; value?: number | string } }
}

export function registerVersionTools(server: McpServer, ctx: ToolContext) {
  const asUser = { user: ctx.user, overrideAccess: false } as const

  server.registerTool(
    'list_versions',
    {
      title: 'История версий',
      description:
        'Сохранённые версии материала, номера или страницы - от новых к старым: когда сохранена, черновик или ' +
        'опубликована, заголовок. autosave - автосохранение из админки. Чтобы вернуть версию - restore_version.',
      inputSchema: {
        collection: z.enum(DRAFT_COLLECTIONS),
        id: ref.describe('id или адрес'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(30)
          .optional()
          .describe('сколько версий, по умолчанию 10'),
      },
      annotations: { readOnlyHint: true },
    },
    ({ collection, id, limit }) =>
      run(async () => {
        const docId = await resolveId(ctx, collection, id)
        const { docs, totalDocs } = await ctx.payload.findVersions({
          collection,
          where: { parent: { equals: docId } },
          sort: '-updatedAt',
          limit: limit ?? 10,
          depth: 0,
          ...asUser,
        })
        return {
          total: totalDocs,
          versions: docs.map((v) => {
            const version = v.version as (Article | Issue | Page) & { _status?: string | null }
            return {
              version_id: String(v.id),
              saved: when(v.updatedAt),
              status: version._status === 'published' ? 'опубликована' : 'черновик',
              autosave: Boolean((v as { autosave?: boolean }).autosave),
              latest: Boolean((v as { latest?: boolean }).latest),
              title: version.title ?? null,
            }
          }),
        }
      }),
  )

  server.registerTool(
    'restore_version',
    {
      title: 'Вернуть версию',
      description:
        'Вернуть прежнюю версию из list_versions: она сохраняется как новый черновик; на сайте ничего не ' +
        'меняется, пока её не опубликуют (publish). Только по прямой просьбе редакции.',
      inputSchema: {
        collection: z.enum(DRAFT_COLLECTIONS),
        version_id: z.union([z.string().min(1), z.number().int().positive()]),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    ({ collection, version_id }) =>
      run(async () => {
        const version = await ctx.payload.findVersionByID({
          collection,
          id: String(version_id),
          depth: 0,
          ...asUser,
        })
        const rawParent = version.parent as number | { id: number }
        const parent = typeof rawParent === 'object' ? rawParent.id : rawParent
        // Прежняя версия сохраняется обычной правкой черновика - тем же путём,
        // что и правки из чата (проверки и хуки те же). Опубликованное не
        // меняется.
        const doc = (await ctx.payload.update({
          collection,
          id: parent,
          data: restorable(version.version as unknown as Record<string, unknown>) as never,
          draft: true,
          depth: 0,
          ...asUser,
        })) as Article | Issue | Page
        return {
          message:
            `Версия от ${when(version.updatedAt)} возвращена черновиком: ${COLLECTION_LABELS[collection]} «${titleOf(doc)}». ` +
            'На сайте прежняя версия, пока не опубликуете.',
          id: doc.id,
        }
      }),
  )

  // Документ виден сотруднику и его можно менять - иначе планировать нельзя.
  async function loadForSchedule(collection: ScheduleCollection, id: number) {
    return (await ctx.payload.findByID({
      collection,
      id,
      draft: true,
      depth: 0,
      ...asUser,
    })) as Article | Issue
  }

  server.registerTool(
    'schedule_publish',
    {
      title: 'Опубликовать по расписанию',
      description:
        'Запланировать публикацию (или снятие с публикации) материала или номера на заданное время. ' +
        'Сайт выполнит её сам, с точностью до минуты, и опубликует последнюю версию черновика на тот момент. ' +
        'Время - по Москве, например 2026-12-24T10:00. Только по прямой просьбе. Рекламный материал без ' +
        'рекламодателя, ИНН и erid запланировать нельзя.',
      inputSchema: {
        collection: z.enum(SCHEDULE_COLLECTIONS),
        id: ref.describe('id или адрес'),
        at: z.string().min(10).describe('Когда, по Москве: 2026-12-24T10:00'),
        action: z.enum(['publish', 'unpublish']).optional().describe('по умолчанию publish'),
      },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    ({ collection, id, at, action }) =>
      run(async () => {
        const type = action ?? 'publish'
        const docId = await resolveId(ctx, collection, id)
        const date = parseMoscowTime(at)
        const doc = await loadForSchedule(collection, docId)
        if (type === 'publish' && collection === 'articles') {
          const errors = getAdMarkingErrors(doc as Article)
          if (errors.length)
            throw new Error(`Не запланировано:\n${errors.map((e) => `- ${e.message}`).join('\n')}`)
        }
        const { docs: same } = await ctx.payload.find({
          collection: 'payload-jobs',
          where: {
            and: [
              ...upcomingWhere(collection, docId),
              { waitUntil: { equals: date.toISOString() } },
            ],
          },
          limit: 10,
          depth: 0,
        })
        if ((same as Job[]).some((job) => (job.input?.type ?? 'publish') === type))
          throw new Error('На это время уже запланировано то же самое.')
        const job = await ctx.payload.jobs.queue({
          task: TASK,
          input: {
            type,
            doc: { relationTo: collection, value: docId },
            user: { relationTo: 'users', value: ctx.user.id },
          },
          waitUntil: date,
        })
        return {
          message: `${type === 'publish' ? 'Публикация' : 'Снятие с публикации'} запланировано на ${when(date)}: ${COLLECTION_LABELS[collection]} «${titleOf(doc)}».`,
          job_id: job.id,
        }
      }),
  )

  server.registerTool(
    'list_scheduled',
    {
      title: 'Что запланировано',
      description:
        'Запланированные публикации и снятия с публикации: для одного документа (collection и id) или все ближайшие.',
      inputSchema: {
        collection: z.enum(SCHEDULE_COLLECTIONS).optional(),
        id: ref.optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        if (id !== undefined && !collection) throw new Error('Укажите и collection, и id.')
        const docId = collection && id !== undefined ? await resolveId(ctx, collection, id) : null
        if (collection && docId) await loadForSchedule(collection, docId)
        const { docs } = await ctx.payload.find({
          collection: 'payload-jobs',
          where: { and: upcomingWhere(collection, docId) },
          sort: 'waitUntil',
          limit: 50,
          depth: 0,
        })
        const items = []
        for (const job of docs as Job[]) {
          const target = job.input?.doc
          if (!target || !SCHEDULE_COLLECTIONS.includes(target.relationTo as ScheduleCollection))
            continue
          const relation = target.relationTo as ScheduleCollection
          const doc = await ctx.payload
            .findByID({
              collection: relation,
              id: Number(target.value),
              draft: true,
              depth: 0,
              ...asUser,
            })
            .catch(() => null)
          if (!doc) continue
          items.push({
            job_id: job.id,
            action: job.input?.type === 'unpublish' ? 'unpublish' : 'publish',
            at: job.waitUntil ? when(job.waitUntil) : null,
            collection: relation,
            id: doc.id,
            title: titleOf(doc as Article | Issue),
          })
        }
        return { scheduled: items }
      }),
  )

  server.registerTool(
    'cancel_scheduled',
    {
      title: 'Отменить запланированное',
      description:
        'Отменить запланированную публикацию или снятие с публикации (job_id из list_scheduled).',
      inputSchema: { job_id: z.union([z.number().int().positive(), z.string().min(1)]) },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    ({ job_id }) =>
      run(async () => {
        const { docs } = await ctx.payload.find({
          collection: 'payload-jobs',
          where: {
            and: [
              { id: { equals: job_id } },
              { taskSlug: { equals: TASK } },
              { completedAt: { exists: false } },
            ],
          },
          limit: 1,
          depth: 0,
        })
        const job = docs[0] as Job | undefined
        const target = job?.input?.doc
        if (
          !job ||
          !target ||
          !SCHEDULE_COLLECTIONS.includes(target.relationTo as ScheduleCollection)
        )
          throw new Error('Такой запланированной публикации нет (возможно, она уже выполнена).')
        const doc = await loadForSchedule(
          target.relationTo as ScheduleCollection,
          Number(target.value),
        )
        await ctx.payload.delete({ collection: 'payload-jobs', id: job.id })
        return {
          message: `Отменено: ${job.input?.type === 'unpublish' ? 'снятие с публикации' : 'публикация'} «${titleOf(doc)}»${job.waitUntil ? ` на ${when(job.waitUntil)}` : ''}.`,
        }
      }),
  )
}

// Данные версии без служебных полей: id, даты, статус и корзина задаются
// заново при сохранении.
export function restorable(version: Record<string, unknown>) {
  const { id: _id, createdAt: _c, updatedAt: _u, _status: _s, deletedAt: _d, ...data } = version
  return data
}

// Будущие задачи публикации (для документа или все).
function upcomingWhere(collection?: DraftCollection | null, id?: number | null): Where[] {
  const where: Where[] = [
    { taskSlug: { equals: TASK } },
    { waitUntil: { greater_than: new Date().toISOString() } },
    { completedAt: { exists: false } },
    { hasError: { not_equals: true } },
  ]
  if (collection) where.push({ 'input.doc.relationTo': { equals: collection } })
  if (id) where.push({ 'input.doc.value': { in: [String(id), id] } })
  return where
}
