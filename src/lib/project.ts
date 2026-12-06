import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { publicClient, sessionClient } from './supabase/server'
import type { PublicProject } from './supabase/types'

export const projectSlug = 'unser-hausbau'

type PublicProjectResult =
  | { status: 'unconfigured' | 'empty' | 'error' }
  | { status: 'published'; project: PublicProject }

export async function getPublicProject(): Promise<PublicProjectResult> {
  const client = publicClient()
  if (!client) return { status: 'unconfigured' }

  const { data, error } = await client.rpc('read_public_project', { p_slug: projectSlug }).maybeSingle()
  if (error) return { status: 'error' }
  if (!data) return { status: 'empty' }
  return { status: 'published', project: data }
}

export const getProjectAdmin = cache(async () => {
  const client = await sessionClient()
  if (!client) return { status: 'setup' } as const

  const { data: { user }, error: authError } = await client.auth.getUser()
  if (authError || !user) return { status: 'required' } as const

  // RLS resolves the selected project only for current project admins.
  const { data: project, error } = await client
    .from('projects').select('id').eq('slug', projectSlug).maybeSingle()
  if (error || !project) return { status: 'denied' } as const

  return { status: 'admin', client, projectId: project.id, user } as const
})

export async function requireProjectAdmin() {
  const access = await getProjectAdmin()
  if (access.status !== 'admin') redirect(`/login?status=${access.status}`)
  return access
}
