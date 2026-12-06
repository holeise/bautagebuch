'use server'

import { assistantModes, type AssistantMode } from '@/lib/assistant-fields'
import { assistantConfig, configuredAssistant } from '@/lib/assistant-provider'
import { documentBucket, documentPath } from '@/lib/document-fields'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'

export type AssistantState = FormState & { draft?: string }

export async function generateDraft(_: AssistantState, values: FormData): Promise<AssistantState> {
  const { client, projectId } = await requireProjectAdmin()
  const config = assistantConfig()
  if (!config) return { error: 'Es wurde kein selbst betriebener KI-Anbieter eingerichtet.' }
  if (values.get('confirm') !== 'on') return { error: 'Bestätige die einmalige Übermittlung an deinen KI-Dienst.' }
  const mode = values.get('mode')
  const input = values.get('input')
  const audio = values.get('audio')
  if (typeof mode !== 'string') return { error: 'Wähle die gewünschte Funktion.' }
  let recording: { mime: string; id: string } | null = null
  if (mode === 'transcribe') {
    if (!config.transcript || typeof audio !== 'string' || !isUuid(audio)) return { error: 'Wähle eine Aufnahme für die Transkription.' }
    const { data } = await client.from('project_documents').select('id, mime, bytes').eq('project_id', projectId).eq('id', audio)
      .eq('state', 'ready').in('mime', ['audio/mp4', 'audio/webm', 'audio/ogg', 'audio/mpeg']).maybeSingle()
    if (!data || data.bytes > 8 * 1024 * 1024) return { error: 'Wähle eine Audioaufnahme bis 8 MiB aus diesem Projekt.' }
    recording = data
  } else if (!config.model || !Object.hasOwn(assistantModes, mode) || typeof input !== 'string' ||
      !input.trim() || input.length > 8000) return { error: 'Wähle eine Funktion und gib bis zu 8000 Zeichen Quellenmaterial ein.' }

  const { data: accepted } = await client.rpc('reserve_assistant_request', { p_project: projectId, p_limit: config.limit })
  if (!accepted) return { error: 'Das Nutzungslimit ist erreicht oder die letzte Anfrage liegt weniger als 15 Sekunden zurück.' }
  const provider = configuredAssistant(config)
  try {
    let draft: string | null
    if (recording) {
      const file = await client.storage.from(documentBucket).download(documentPath(projectId, recording.id))
      if (file.error || !file.data) return { error: 'Die Aufnahme konnte nicht geladen werden.' }
      draft = await provider.transcribe(file.data, recording.mime)
    } else {
      draft = await provider.draft(mode as AssistantMode, String(input).trim())
    }
    return draft ? { draft, success: 'Entwurf erstellt.' } : { error: 'Der KI-Dienst hat keinen Entwurf geliefert.' }
  } catch {
    return { error: 'Der KI-Dienst ist gerade nicht erreichbar.' }
  }
}
