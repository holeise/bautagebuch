import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'Casa del Holei', short_name: 'Casa del Holei',
    description: 'Unser Zuhause. Unsere Geschichte.',
    start_url: '/', scope: '/', display: 'standalone', lang: 'de-DE',
    theme_color: '#FBF7F0', background_color: '#FBF7F0',
    icons: [
      { src: '/icons/hausbau-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/hausbau-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/hausbau-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
