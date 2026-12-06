import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { sessionClient } from './supabase/server'

export const projectSlug = 'unser-hausbau'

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
