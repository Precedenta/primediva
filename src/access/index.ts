import type { Access, FieldAccess } from 'payload'

// Роли (TZ.md, раздел 2): admin - всё; editor - материалы и медиа,
// без настроек сайта и пользователей.
export const ROLES = ['admin', 'editor'] as const
export type Role = (typeof ROLES)[number]

type MaybeUser = { id?: number | string; role?: string | null } | null | undefined

export const isAdminUser = (user: MaybeUser): boolean => user?.role === 'admin'

export const anyone: Access = () => true

export const isLoggedIn: Access = ({ req }) => Boolean(req.user)

export const isAdmin: Access = ({ req }) => isAdminUser(req.user)

export const isAdminField: FieldAccess = ({ req }) => isAdminUser(req.user)

// Анонимный посетитель видит только опубликованное; сотрудники - всё.
export const publishedOrLoggedIn: Access = ({ req }) => {
  if (req.user) return true
  return { _status: { equals: 'published' } }
}

export const adminOrSelf: Access = ({ req }) => {
  const user = req.user as MaybeUser
  if (!user) return false
  if (isAdminUser(user)) return true
  return { id: { equals: user.id } }
}
