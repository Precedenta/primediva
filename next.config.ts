import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Компактная сборка для Docker-образа (только нужные файлы).
  output: 'standalone',
  images: {
    // Картинки только свои (медиатека Payload), никаких внешних источников.
    localPatterns: [{ pathname: '/api/media/file/**' }],
  },
  // Страницу согласия коннектора нельзя встроить в чужой сайт (защита
  // от подмены кликов).
  async headers() {
    return [
      {
        source: '/oauth/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          // same-origin: адрес страницы не уходит наружу, но форма согласия
          // отправляется с заголовком Origin (с no-referrer браузер шлёт null)
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ]
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }
    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
