import sharp from 'sharp'

// Демо-фото: генерируются программно (градиент и силуэт), чтобы не
// использовать чужие снимки. На реальном сайте их заменят фото редакции.

type Placeholder = {
  width: number
  height: number
  from: string
  to: string
  figure?: string // цвет силуэта; без него - абстрактная картинка
}

function svg({ width: w, height: h, from, to, figure }: Placeholder): string {
  const frame = Math.max(2, Math.round(w / 400))
  const silhouette = figure
    ? `<circle cx="${w * 0.5}" cy="${h * 0.36}" r="${w * 0.13}" fill="${figure}"/>
       <ellipse cx="${w * 0.5}" cy="${h * 0.86}" rx="${w * 0.32}" ry="${h * 0.28}" fill="${figure}"/>`
    : `<circle cx="${w * 0.68}" cy="${h * 0.4}" r="${Math.min(w, h) * 0.26}" fill="#ffffff" fill-opacity="0.18"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  ${silhouette}
  <rect x="${w * 0.04}" y="${h * 0.04}" width="${w * 0.92}" height="${h * 0.92}" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="${frame}"/>
</svg>`
}

export async function placeholderJpeg(p: Placeholder): Promise<Buffer> {
  return sharp(Buffer.from(svg(p))).jpeg({ quality: 82 }).toBuffer()
}

export const PORTRAIT = { width: 1600, height: 2000 }
export const LANDSCAPE = { width: 2400, height: 1600 }
