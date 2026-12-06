import type { Metadata } from 'next'
import { AssistantForm } from '@/components/assistant-form'
import { assistantConfig } from '@/lib/assistant-provider'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'KI-Assistent' }
export const maxDuration = 60

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ audio?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const config = assistantConfig()
  const { audio } = await searchParams
  const recordings = config?.transcript ? await client.from('project_documents').select('id, original_name')
    .eq('project_id', projectId).eq('state', 'ready').in('mime', ['audio/mp4', 'audio/webm', 'audio/ogg', 'audio/mpeg'])
    .lte('bytes', 8 * 1024 * 1024).order('created_at', { ascending: false }).limit(200) : null
  const clips = recordings?.data ?? []
  return <div className="page-stack">
    <div className="page-heading"><h1>KI-Assistent</h1></div>
    {config && (config.model || clips.length)
      ? <AssistantForm host={config.host} limit={config.limit} text={Boolean(config.model)} recordings={clips}
          selected={clips.find(({ id }) => id === audio)?.id} />
      : <p className="notice">{config ? 'Es sind noch keine passenden Aufnahmen zur Transkription vorhanden.'
        : 'Optionaler Assistent. In dieser Umgebung wurde kein selbst betriebener KI-Dienst konfiguriert.'}</p>}
    {recordings?.error && <p className="notice notice-error" role="alert">Die Audioaufnahmen konnten nicht geladen werden.</p>}
  </div>
}
