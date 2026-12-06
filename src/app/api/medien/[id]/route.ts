import { createClient } from '@supabase/supabase-js'
import { isUuid } from '@/lib/journal'
import { getProjectAdmin } from '@/lib/project'
import { getVisitor } from '@/lib/visitor'
import { previewsBucket } from '@/lib/media-fields'
import { supabaseConfig, supabaseFetch } from '@/lib/supabase/config'

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const missing = () => new Response(null, { status: 404, headers })
  if (!isUuid(id)) return missing()

  const admin = await getProjectAdmin()
  let signedUrl: string | undefined
  if (admin.status === 'admin') {
    const { data } = await admin.client.from('project_media').select('id')
      .eq('project_id', admin.projectId).eq('id', id).eq('status', 'ready').maybeSingle()
    if (data) {
      const result = await admin.client.storage.from(previewsBucket).createSignedUrl(`${admin.projectId}/${id}/preview.webp`, 30)
      signedUrl = result.data?.signedUrl
    }
  }
  if (!signedUrl) {
    const visitor = await getVisitor()
    const config = supabaseConfig()
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!visitor || !config || !key || visitor.scope === 'upload') return missing()
    const { data: path } = await visitor.client.rpc('resolve_visitor_preview', { p_secret: visitor.secret, p_media_id: id })
    if (!path) return missing()
    const [projectId, mediaId, filename, trailing] = path.split('/')
    if (!isUuid(projectId) || mediaId !== id || filename !== 'preview.webp' || trailing !== undefined) return missing()
    // The privileged Storage client signs one validated derivative path from the authorization RPC.
    const storage = createClient(config.url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: supabaseFetch },
    }).storage
    const result = await storage.from(previewsBucket).createSignedUrl(path, 30)
    signedUrl = result.data?.signedUrl
  }
  if (!signedUrl) return missing()
  try {
    const source = await fetch(signedUrl, { cache: 'no-store', redirect: 'error' })
    if (!source.ok || !source.body) return missing()
    return new Response(source.body, { headers: { ...headers, 'Content-Type': 'image/webp' } })
  } catch {
    return missing()
  }
}
