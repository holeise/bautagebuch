import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  experimental: { useTypeScriptCli: false },
  serverExternalPackages: ['exifr', 'ffmpeg-static'],
  outputFileTracingIncludes: { '/beitragen': ['./node_modules/ffmpeg-static/ffmpeg'], '/admin/medien': ['./node_modules/ffmpeg-static/ffmpeg'], '/pdf-worker': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs'] },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
      ...['/', '/bautagebuch/:path*', '/galerie', '/admin/:path*', '/login', '/passwort/:path*', '/auth/:path*', '/einladung', '/api/:path*', '/beitragen', '/datenschutz'].map((source) => ({
        source,
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      })),
    ]
  },
}

export default config
