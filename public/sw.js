const offline = `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Keine Verbindung · Casa del Holei</title>
<style>body{background:#fbf7f0;color:#493e35;font:1rem system-ui;max-width:34rem;margin:10vh auto;padding:1.5rem}
a{display:inline-flex;align-items:center;min-height:44px;color:#763c29;font-weight:bold}</style></head>
<body><main><h1>Keine Verbindung</h1><p>Verbinde dein Gerät mit dem Internet, um das private Bautagebuch zu öffnen.</p><a href="/">Erneut versuchen</a></main></body></html>`

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.mode !== 'navigate') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  event.respondWith(fetch(event.request).catch(() => new Response(offline, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  })))
})
