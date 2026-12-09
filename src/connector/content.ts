// Перевод содержания материалов между видом для чата и форматом сайта.
// Чат видит блоки как простые объекты, а форматированный текст - как
// Markdown. Блоки, которые чат не меняет, передаются ссылкой { type: 'keep' }
// и сохраняются как есть, байт в байт: так правка одного абзаца не
// затрагивает остальной текст.
import {
  convertLexicalToMarkdown,
  convertMarkdownToLexical,
  editorConfigFactory,
} from '@payloadcms/richtext-lexical'
import type { SanitizedServerEditorConfig } from '@payloadcms/richtext-lexical'
import type { Payload } from 'payload'
import { z } from 'zod'

import type { Media } from '@/payload-types'

type EditorState = Parameters<typeof convertLexicalToMarkdown>[0]['data']

let editorConfig: Promise<SanitizedServerEditorConfig> | null = null

function getEditorConfig(payload: Payload) {
  editorConfig ??= editorConfigFactory.default({ config: payload.config })
  return editorConfig
}

export async function toMarkdown(payload: Payload, data: unknown): Promise<string> {
  if (!data || typeof data !== 'object' || !('root' in data)) return ''
  return convertLexicalToMarkdown({
    data: data as EditorState,
    editorConfig: await getEditorConfig(payload),
  })
}

export async function fromMarkdown(payload: Payload, markdown: string) {
  return convertMarkdownToLexical({ editorConfig: await getEditorConfig(payload), markdown })
}

// --- Блоки в виде для чата -------------------------------------------------

const mediaId = z
  .number()
  .int()
  .positive()
  .describe('id фото из медиатеки (list_items, collection=media)')

export const blockInput = z.discriminatedUnion('type', [
  z
    .object({ type: z.literal('keep'), id: z.string().describe('id существующего блока') })
    .describe('Оставить существующий блок без изменений (id из get_article / get_page)'),
  z.object({
    type: z.literal('text'),
    markdown: z
      .string()
      .min(1)
      .describe('Текст в Markdown: абзацы, **жирный**, *курсив*, ## подзаголовки, списки, ссылки'),
  }),
  z.object({
    type: z.literal('qa'),
    question: z.string().min(1).describe('Вопрос редакции, простой текст'),
    answer_markdown: z.string().min(1).describe('Ответ героини, Markdown'),
  }),
  z.object({ type: z.literal('quote'), text: z.string().min(1), author: z.string().optional() }),
  z.object({
    type: z.literal('image'),
    media_id: mediaId,
    caption: z.string().optional().describe('Подпись; если пусто - из медиатеки'),
    photographer: z.string().optional(),
  }),
  z.object({
    type: z.literal('gallery'),
    images: z.array(z.object({ media_id: mediaId, caption: z.string().optional() })).min(2),
  }),
  z.object({
    type: z.literal('video'),
    url: z.string().describe('Ссылка на ролик VK Видео, Rutube или YouTube'),
    caption: z.string().optional(),
  }),
  z.object({ type: z.literal('divider') }),
])

export type BlockInput = z.infer<typeof blockInput>

type StoredBlock = { id?: string | null; blockType: string; [key: string]: unknown }

const refId = (value: unknown): number | null => {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value) return (value as { id: number }).id
  return null
}

const optional = (value: string | undefined) => (value && value.trim() ? value : null)

// Блоки сайта -> вид для чата.
export async function blocksToChat(payload: Payload, blocks: StoredBlock[] | null | undefined) {
  const result: Record<string, unknown>[] = []
  for (const block of blocks ?? []) {
    const base = { id: block.id, type: block.blockType }
    switch (block.blockType) {
      case 'text':
        result.push({ ...base, markdown: await toMarkdown(payload, block.body) })
        break
      case 'qa':
        result.push({
          ...base,
          question: block.question,
          answer_markdown: await toMarkdown(payload, block.answer),
        })
        break
      case 'quote':
        result.push({ ...base, text: block.text, author: block.author ?? undefined })
        break
      case 'image':
        result.push({
          ...base,
          media_id: refId(block.image),
          caption: block.caption ?? undefined,
          photographer: block.photographer ?? undefined,
        })
        break
      case 'gallery':
        result.push({
          ...base,
          images: ((block.images as { image: unknown; caption?: string | null }[]) ?? []).map(
            (item) => ({
              media_id: refId(item.image),
              caption: item.caption ?? undefined,
            }),
          ),
        })
        break
      case 'video':
        result.push({ ...base, url: block.url, caption: block.caption ?? undefined })
        break
      default:
        result.push(base)
    }
  }
  return result
}

// Вид для чата -> блоки сайта. Неизвестный id в { type: 'keep' } - ошибка,
// чтобы случайно не потерять блок.
export async function chatToBlocks(
  payload: Payload,
  input: BlockInput[],
  existing: StoredBlock[] | null | undefined,
  allowed: readonly string[],
): Promise<StoredBlock[]> {
  const byId = new Map(
    (existing ?? []).filter((block) => block.id).map((block) => [block.id as string, block]),
  )
  const blocks: StoredBlock[] = []
  for (const [index, block] of input.entries()) {
    if (block.type !== 'keep' && !allowed.includes(block.type)) {
      throw new Error(
        `Блок №${index + 1}: тип «${block.type}» здесь не используется. Можно: ${allowed.join(', ')}.`,
      )
    }
    switch (block.type) {
      case 'keep': {
        const kept = byId.get(block.id)
        if (!kept) throw new Error(`Блок №${index + 1}: блока с id «${block.id}» нет в документе.`)
        // один блок можно оставить только один раз (повтор - ошибка)
        byId.delete(block.id)
        blocks.push(kept)
        break
      }
      case 'text':
        blocks.push({ blockType: 'text', body: await fromMarkdown(payload, block.markdown) })
        break
      case 'qa':
        blocks.push({
          blockType: 'qa',
          question: block.question,
          answer: await fromMarkdown(payload, block.answer_markdown),
        })
        break
      case 'quote':
        blocks.push({ blockType: 'quote', text: block.text, author: optional(block.author) })
        break
      case 'image':
        blocks.push({
          blockType: 'image',
          image: block.media_id,
          caption: optional(block.caption),
          photographer: optional(block.photographer),
        })
        break
      case 'gallery':
        blocks.push({
          blockType: 'gallery',
          images: block.images.map((item) => ({
            image: item.media_id,
            caption: optional(item.caption),
          })),
        })
        break
      case 'video':
        blocks.push({ blockType: 'video', url: block.url, caption: optional(block.caption) })
        break
      case 'divider':
        blocks.push({ blockType: 'divider' })
        break
    }
  }
  return blocks
}

// Фото коротко: чтобы чат понимал, что стоит в материале.
export function mediaSummary(value: unknown) {
  if (!value || typeof value !== 'object') return typeof value === 'number' ? { id: value } : null
  const media = value as Media
  return {
    id: media.id,
    alt: media.alt,
    caption: media.caption ?? undefined,
    url: media.url ?? undefined,
  }
}
