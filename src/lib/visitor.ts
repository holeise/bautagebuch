import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { getProjectAdmin, projectSlug } from './project'
import { publicClient } from './supabase/server'
import { sessionCookieOptions } from './supabase/config'

export const visitorCookie = process.env.NODE_ENV === 'production' ? '__Host-hausbau-visitor' : 'hausbau-visitor'
export const visitorCookieOptions = { ...sessionCookieOptions, maxAge: 7 * 24 * 60 * 60 }
export const visitorSecretPattern = /^[A-Za-z0-9_-]{43}$/

export const getVisitor = cache(async () => {
  const secret = (await cookies()).get(visitorCookie)?.value
  if (!secret || !visitorSecretPattern.test(secret)) return null
  const client = publicClient()
  if (!client) return null
  const { data: scope } = await client.rpc('visitor_access', { p_secret: secret })
  return scope ? { client, secret, scope } : null
})

export const getReadingAccess = cache(async () => {
  const [admin, visitor] = await Promise.all([getProjectAdmin(), getVisitor()])
  if (admin.status === 'admin') return { kind: 'admin', ...admin } as const
  if (visitor?.scope === 'project') return { kind: 'visitor', ...visitor } as const
  if (visitor) return null
  const client = publicClient()
  const { data } = await client?.rpc('web_access', { p_slug: projectSlug }).maybeSingle() ?? { data: null }
  return client && data ? { kind: 'public', client, visibility: data } as const : null
})

export async function readDashboard(access: NonNullable<Awaited<ReturnType<typeof getReadingAccess>>>) {
  if (access.kind === 'visitor') {
    return access.client.rpc('read_visitor_project', { p_secret: access.secret }).maybeSingle()
  }
  if (access.kind === 'public') return access.client.rpc('read_web_dashboard', { p_slug: projectSlug }).maybeSingle()
  const { client, projectId } = access
  const settings = await client.from('project_public_settings')
    .select('name, description, phase, progress').eq('project_id', projectId).eq('is_published', true).maybeSingle()
  if (!settings.data) return settings
  const milestones = await client.from('project_milestones')
    .select('title, milestone_date').eq('project_id', projectId).eq('is_published', true).order('milestone_date')
  return {
    data: { ...settings.data, milestones: (milestones.data ?? []).map(({ title, milestone_date }) => ({ title, date: milestone_date })) },
    error: milestones.error,
  }
}
