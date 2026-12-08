import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { adminOrSelf, isAdmin, isAdminUser } from '@/access'

// Первый пользователь (создаётся на экране первого входа в /admin) всегда
// становится администратором.
const firstUserIsAdmin: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create') return data
  const { totalDocs } = await req.payload.count({ collection: 'users', req })
  if (totalDocs === 0) return { ...data, role: 'admin' }
  return data
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Пользователь', plural: 'Пользователи' },
  auth: true,
  admin: {
    group: 'Настройки',
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'role'],
    // Редактор не видит пользователей (TZ.md, раздел 2). Свой профиль
    // он открывает через меню аккаунта.
    hidden: ({ user }) => !isAdminUser(user),
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    read: adminOrSelf,
    create: isAdmin,
    update: adminOrSelf,
    delete: isAdmin,
    unlock: isAdmin,
  },
  hooks: {
    beforeChange: [firstUserIsAdmin],
  },
  fields: [
    { name: 'name', type: 'text', label: 'Имя' },
    {
      name: 'role',
      type: 'select',
      label: 'Роль',
      required: true,
      defaultValue: 'editor',
      saveToJWT: true,
      options: [
        { label: 'Администратор', value: 'admin' },
        { label: 'Редактор', value: 'editor' },
      ],
      access: {
        // Менять роли может только администратор. Без пользователя - это
        // экран создания первого пользователя (его делает админом хук выше).
        create: ({ req }) => !req.user || isAdminUser(req.user),
        update: ({ req }) => isAdminUser(req.user),
      },
      admin: {
        description: 'Редактор работает с материалами и медиа; настройки и пользователи ему не видны.',
      },
    },
  ],
}
