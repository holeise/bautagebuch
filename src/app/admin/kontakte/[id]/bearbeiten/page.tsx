import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ContactForm } from '@/components/contact-form'
import { contactFacets } from '@/lib/contact-directory'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function EditContact({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [{ data, error }, facets] = await Promise.all([
    access.client.from('contacts').select('*').eq('id', id).eq('project_id', access.projectId).maybeSingle(),
    contactFacets(access),
  ])
  if (error) return <p className="notice notice-error" role="alert">Der Kontakt konnte nicht geladen werden.</p>
  if (!data) notFound()
  return <div className="page-stack">
    <Link href={`/admin/kontakte/${id}`} className="text-link">Zur Karteikarte</Link>
    <h1>Karteikarte bearbeiten</h1>
    <section className="form-panel"><ContactForm contact={data} categories={facets.categories} /></section>
  </div>
}
