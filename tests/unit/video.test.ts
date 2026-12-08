import { describe, expect, it } from 'vitest'

import { parseVideoUrl } from '@/lib/video'

describe('ссылки на видео', () => {
  it('YouTube - разные виды ссылок, встраивание без cookie', () => {
    const embed = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.embedUrl).toBe(embed)
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ')?.embedUrl).toBe(embed)
    expect(parseVideoUrl('https://youtube.com/shorts/dQw4w9WgXcQ')?.embedUrl).toBe(embed)
  })

  it('Rutube', () => {
    const id = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
    expect(parseVideoUrl(`https://rutube.ru/video/${id}/`)).toEqual({
      provider: 'rutube',
      embedUrl: `https://rutube.ru/play/embed/${id}`,
    })
  })

  it('VK Видео', () => {
    expect(parseVideoUrl('https://vkvideo.ru/video-12345_456239017')?.embedUrl).toBe(
      'https://vkvideo.ru/video_ext.php?oid=-12345&id=456239017',
    )
    expect(parseVideoUrl('https://vk.com/club1?z=video-1_2%2Fpl')?.embedUrl).toBe(
      'https://vkvideo.ru/video_ext.php?oid=-1&id=2',
    )
    expect(parseVideoUrl('https://vk.com/video_ext.php?oid=-1&id=2&hash=abc')?.embedUrl).toBe(
      'https://vkvideo.ru/video_ext.php?oid=-1&id=2&hash=abc',
    )
  })

  it('другие сайты и мусор не принимаются', () => {
    expect(parseVideoUrl('https://vimeo.com/123')).toBeNull()
    expect(parseVideoUrl('javascript:alert(1)')).toBeNull()
    expect(parseVideoUrl('не ссылка')).toBeNull()
    expect(parseVideoUrl('https://www.youtube.com/watch?v=short')).toBeNull()
  })
})
