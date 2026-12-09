// Правило маркировки и роли - на настоящей PostgreSQL через Payload.
// Запускается в CI (нужны DATABASE_URI и PAYLOAD_SECRET, база после миграций).
import config from '@payload-config'
import { getPayload, type Payload, ValidationError } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { placeholderJpeg } from '@/seed/images'

let payload: Payload
let rubricId: number
let mediaId: number
const uid = Date.now().toString(36)
const cleanup: { collection: 'articles' | 'rubrics' | 'media' | 'users'; id: number }[] = []

const fullMarking = {
  isAd: true,
  advertiserName: 'ООО «Тест»',
  advertiserInn: '7700000000',
  erid: 'TEST-ERID',
}

let counter = 0
function base() {
  counter += 1
  return {
    title: `Тестовый материал ${counter} ${uid}`,
    slug: `test-${counter}-${uid}`,
    rubric: rubricId,
    heroImage: mediaId,
  }
}

async function createDraft(data: Record<string, unknown>) {
  const doc = await payload.create({
    collection: 'articles',
    data: { ...base(), _status: 'draft', ...data },
    draft: true,
  })
  cleanup.push({ collection: 'articles', id: doc.id })
  return doc
}

async function errorPaths(promise: Promise<unknown>): Promise<string[]> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ValidationError)
    const errors = (error as ValidationError).data.errors
    for (const e of errors) expect(e.message).toMatch(/[а-яё]/i) // сообщения по-русски
    return errors.map((e) => e.path)
  }
  throw new Error('Ожидалась ошибка валидации, но операция прошла')
}

beforeAll(async () => {
  payload = await getPayload({ config })
  const rubric = await payload.create({
    collection: 'rubrics',
    data: { title: `Тест ${uid}`, slug: `test-rubric-${uid}` },
  })
  rubricId = rubric.id
  cleanup.push({ collection: 'rubrics', id: rubric.id })

  const data = await placeholderJpeg({ width: 400, height: 500, from: '#eeeeee', to: '#999999' })
  const media = await payload.create({
    collection: 'media',
    data: { alt: 'Тестовое фото' },
    file: { data, mimetype: 'image/jpeg', name: `test-${uid}.jpg`, size: data.length },
  })
  mediaId = media.id
  cleanup.push({ collection: 'media', id: media.id })
})

afterAll(async () => {
  for (const { collection, id } of cleanup.reverse()) {
    await payload.delete({ collection, id }).catch(() => undefined)
  }
  await payload?.destroy()
})

describe('правило маркировки рекламы (сервер)', () => {
  it('черновик платного материала без маркировки сохраняется', async () => {
    const doc = await createDraft({ type: 'partner' })
    expect(doc._status).toBe('draft')
  })

  it('публикация платного материала без маркировки отклоняется', async () => {
    const doc = await createDraft({ type: 'partner' })
    const paths = await errorPaths(
      payload.update({ collection: 'articles', id: doc.id, data: { _status: 'published' } }),
    )
    expect(paths).toEqual(['advertising.advertiserName', 'advertising.advertiserInn', 'advertising.erid'])

    const stored = await payload.findByID({ collection: 'articles', id: doc.id, draft: false })
    expect(stored._status).not.toBe('published')
  })

  it('создать сразу опубликованным без маркировки нельзя', async () => {
    const paths = await errorPaths(
      payload.create({ collection: 'articles', data: { ...base(), type: 'partner', _status: 'published' } }),
    )
    expect(paths).toContain('advertising.erid')
  })

  it('признак «реклама» у интервью тоже требует маркировку', async () => {
    const doc = await createDraft({ type: 'interview', advertising: { isAd: true } })
    const paths = await errorPaths(
      payload.update({ collection: 'articles', id: doc.id, data: { _status: 'published' } }),
    )
    expect(paths).toHaveLength(3)
  })

  it('без одного erid публикация отклоняется', async () => {
    const doc = await createDraft({ type: 'partner', advertising: { ...fullMarking, erid: '' } })
    const paths = await errorPaths(
      payload.update({ collection: 'articles', id: doc.id, data: { _status: 'published' } }),
    )
    expect(paths).toEqual(['advertising.erid'])
  })

  it('нельзя сделать опубликованный материал платным без маркировки', async () => {
    const doc = await payload.create({
      collection: 'articles',
      data: { ...base(), type: 'feature', _status: 'published' },
    })
    cleanup.push({ collection: 'articles', id: doc.id })
    const paths = await errorPaths(payload.update({ collection: 'articles', id: doc.id, data: { type: 'partner' } }))
    expect(paths).toHaveLength(3)
  })

  it('с полной маркировкой - публикуется', async () => {
    const doc = await createDraft({ type: 'partner', advertising: fullMarking })
    const published = await payload.update({ collection: 'articles', id: doc.id, data: { _status: 'published' } })
    expect(published._status).toBe('published')
    expect(published.publishedAt).toBeTruthy()
  })

  it('обычный материал публикуется без маркировки', async () => {
    const doc = await payload.create({ collection: 'articles', data: { ...base(), type: 'feature', _status: 'published' } })
    cleanup.push({ collection: 'articles', id: doc.id })
    expect(doc._status).toBe('published')
  })
})

describe('роли', () => {
  it('редактор не видит других пользователей, не меняет роль и настройки', async () => {
    const admin = await payload.create({
      collection: 'users',
      data: { email: `admin-${uid}@example.com`, password: `pw-${uid}-A1!`, role: 'admin' },
    })
    cleanup.push({ collection: 'users', id: admin.id })
    const editor = await payload.create({
      collection: 'users',
      data: { email: `editor-${uid}@example.com`, password: `pw-${uid}-E1!`, role: 'editor' },
    })
    cleanup.push({ collection: 'users', id: editor.id })
    expect(editor.role).toBe('editor')
    // так пользователь выглядит в запросе после входа в админку
    const asEditor = { ...editor, collection: 'users' as const }

    const visible = await payload.find({ collection: 'users', overrideAccess: false, user: asEditor, limit: 100 })
    expect(visible.docs.map((u) => u.id)).toEqual([editor.id])

    const self = await payload.update({
      collection: 'users',
      id: editor.id,
      data: { role: 'admin' },
      overrideAccess: false,
      user: asEditor,
    })
    expect(self.role).toBe('editor')

    await expect(
      payload.updateGlobal({ slug: 'site-settings', data: { tagline: 'взлом' }, overrideAccess: false, user: asEditor }),
    ).rejects.toThrow()

    // а материалы редактор создавать может
    const article = await payload.create({
      collection: 'articles',
      data: { ...base(), type: 'feature', _status: 'draft' },
      draft: true,
      overrideAccess: false,
      user: asEditor,
    })
    cleanup.push({ collection: 'articles', id: article.id })
    expect(article.id).toBeTruthy()
  })
})
