import type { CollectionConfig, Field } from 'payload'

import { isAdmin, isAdminUser } from '@/access'

// Служебные записи коннектора для чатов (Claude, ChatGPT). Создаются и
// меняются только кодом входа (OAuth), руками - нет. Администратор видит
// подключения и может отключить любое удалением записи.

const nobody = () => false

// Технические поля: не показываются ни в админке, ни через API.
const secret = (field: Field): Field =>
  ({
    ...field,
    access: { read: nobody, create: nobody, update: nobody },
    admin: { ...('admin' in field ? field.admin : {}), hidden: true },
  }) as Field

// Чат-программы, которые зарегистрировались сами (так требует стандарт
// подключения: каждый чат сообщает свои адреса возврата).
export const ConnectorClients: CollectionConfig = {
  slug: 'connector-clients',
  labels: { singular: 'Чат-программа', plural: 'Чат-программы' },
  admin: { hidden: true, useAsTitle: 'name' },
  access: { read: isAdmin, create: nobody, update: nobody, delete: isAdmin },
  fields: [
    { name: 'clientId', type: 'text', required: true, unique: true, index: true },
    { name: 'name', type: 'text', label: 'Название' },
    { name: 'redirectUris', type: 'json', required: true },
    secret({ name: 'secretHash', type: 'text' }),
    { name: 'lastUsedAt', type: 'date', index: true },
  ],
}

// Подключения: какой сотрудник разрешил какому чату работать с сайтом.
// Удалить запись = отключить чат (ему придётся войти заново).
export const ConnectorSessions: CollectionConfig = {
  slug: 'connector-sessions',
  labels: { singular: 'Подключение чата', plural: 'Подключения чатов' },
  defaultSort: '-lastUsedAt',
  admin: {
    group: 'Сайт',
    useAsTitle: 'clientName',
    defaultColumns: ['clientName', 'user', 'lastUsedAt', 'createdAt'],
    description:
      'Чаты (Claude, ChatGPT), которым сотрудники разрешили работать с сайтом. Чтобы отключить чат - удалите строку.',
    hidden: ({ user }) => !isAdminUser(user),
  },
  access: { read: isAdmin, create: nobody, update: nobody, delete: isAdmin },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      label: 'Сотрудник',
      // не обязательное: при удалении сотрудника ссылка обнуляется, а
      // подключение перестаёт работать (проверяется при каждом входе)
      index: true,
      admin: { readOnly: true },
    },
    { name: 'clientName', type: 'text', label: 'Чат', admin: { readOnly: true } },
    {
      name: 'client',
      type: 'relationship',
      relationTo: 'connector-clients',
      label: 'Программа',
      admin: { readOnly: true, hidden: true },
    },
    {
      name: 'lastUsedAt',
      type: 'date',
      label: 'Последнее обращение',
      index: true,
      admin: { readOnly: true },
    },
    secret({ name: 'codeHash', type: 'text', index: true }),
    secret({ name: 'codeExpiresAt', type: 'date' }),
    secret({ name: 'codeChallenge', type: 'text' }),
    secret({ name: 'redirectUri', type: 'text' }),
    secret({ name: 'resource', type: 'text' }),
    secret({ name: 'scope', type: 'text' }),
    secret({ name: 'accessHash', type: 'text', index: true }),
    secret({ name: 'accessExpiresAt', type: 'date' }),
    secret({ name: 'refreshHash', type: 'text', index: true }),
    secret({ name: 'refreshExpiresAt', type: 'date', index: true }),
  ],
}
