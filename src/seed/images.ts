import sharp from 'sharp'

// Демо-фото: рисуются программно (свет, складки ткани, плёночное зерно), чтобы не
// использовать чужие снимки. На реальном сайте их заменят фото редакции.

type Placeholder = {
  width: number
  height: number
  from: string
  to: string
  // тон складок «шёлка»; без него - натюрморт из простых форм
  figure?: string
  // номер варианта складок (чтобы фото различались)
  variant?: number
}

// Простой предсказуемый генератор чисел: одинаковые фото при каждом запуске.
function random(seed: number) {
  let t = seed + 0x6d2b79f5
  return () => {
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Складки ткани: широкие размытые полосы света и тени.
function satin(w: number, h: number, tone: string, variant: number): string {
  const rnd = random(variant * 7919 + 17)
  const bands: string[] = []
  const count = 9
  const angle = (rnd() - 0.5) * 50
  for (let i = 0; i < count; i++) {
    const x = w * (i / (count - 1)) * 1.6 - w * 0.3 + (rnd() - 0.5) * w * 0.08
    const sway = (rnd() - 0.5) * w * 0.5
    const d = `M ${x.toFixed(0)} ${-h * 0.4} C ${(x + sway).toFixed(0)} ${h * 0.2}, ${(x - sway).toFixed(0)} ${h * 0.8}, ${(x + sway * 0.4).toFixed(0)} ${h * 1.4}`
    const light = i % 2 === 0
    bands.push(
      `<path d="${d}" fill="none" stroke="${light ? '#ffffff' : tone}" stroke-opacity="${light ? 0.3 : 0.45}" stroke-width="${(w * (0.07 + rnd() * 0.08)).toFixed(0)}" stroke-linecap="round"/>`,
    )
  }
  return `<g filter="url(#folds)"><g transform="rotate(${angle.toFixed(1)} ${w / 2} ${h / 2})">${bands.join('')}</g></g>`
}

// Натюрморт: круг-«солнце», арка и тень на «столе».
function stillLife(w: number, h: number, tone: string): string {
  const m = Math.min(w, h)
  return `<g filter="url(#soft)">
    <circle cx="${w * 0.7}" cy="${h * 0.38}" r="${m * 0.2}" fill="#ffffff" fill-opacity="0.28"/>
    <path d="M ${w * 0.26} ${h * 0.78} L ${w * 0.26} ${h * 0.46} A ${m * 0.13} ${m * 0.13} 0 0 1 ${w * 0.26 + m * 0.26} ${h * 0.46} L ${w * 0.26 + m * 0.26} ${h * 0.78} Z" fill="${tone}" fill-opacity="0.55"/>
    <rect x="0" y="${h * 0.78}" width="${w}" height="${h * 0.22}" fill="${tone}" fill-opacity="0.35"/>
    <ellipse cx="${w * 0.26 + m * 0.13}" cy="${h * 0.79}" rx="${m * 0.22}" ry="${m * 0.025}" fill="#000000" fill-opacity="0.18"/>
  </g>`
}

function svg({ width: w, height: h, from, to, figure, variant = 1 }: Placeholder): string {
  const subject = figure ? satin(w, h, figure, variant) : stillLife(w, h, to)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
    </linearGradient>
    <radialGradient id="light" cx="0.3" cy="0.2" r="0.75">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.5" r="0.75">
      <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.35"/>
    </radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="${Math.round(w / 500)}"/></filter>
    <filter id="folds" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.round(w / 45)}"/></filter>
    <filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
    </filter>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect width="100%" height="100%" fill="url(#light)"/>
  ${subject}
  <rect width="100%" height="100%" fill="url(#vignette)"/>
  <rect width="100%" height="100%" filter="url(#grain)" opacity="0.1"/>
</svg>`
}

export async function placeholderJpeg(p: Placeholder): Promise<Buffer> {
  return sharp(Buffer.from(svg(p)))
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer()
}

export const PORTRAIT = { width: 1600, height: 2000 }
export const LANDSCAPE = { width: 2400, height: 1600 }
