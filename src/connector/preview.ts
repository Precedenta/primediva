// Адрес для предпросмотра: только страницы этого сайта (/что-то, без //,
// обратной косой черты, управляющих символов и схем).
export function safePath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
    return null
  if (/[\u0000-\u001f\u007f]/.test(value)) return null
  const url = new URL(value, 'http://site.local')
  return url.origin === 'http://site.local' ? `${url.pathname}${url.search}` : null
}
