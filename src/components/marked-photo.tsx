import { parseAnnotations, type Annotation } from '@/lib/photo-annotations'
import { PhotoMarks } from './photo-marks'

export function MarkedPhoto({ id, alt, marks, cropped = false, eager = false, guest = false }: {
  id: string; alt: string; marks?: Annotation[]; cropped?: boolean; eager?: boolean; guest?: boolean
}) {
  const annotations = parseAnnotations(marks) ?? []
  return <div className="relative overflow-hidden rounded-lg">
    {/* eslint-disable-next-line @next/next/no-img-element -- Require an authorized same-origin image response. */}
    <img src={`/api/${guest ? 'gastmedien' : 'medien'}/${id}${cropped && !guest ? '?format=klein' : ''}`} alt={alt} loading={eager ? 'eager' : 'lazy'}
      className={cropped && !annotations.length ? 'aspect-[4/3] w-full object-cover' : 'block h-auto w-full'} />
    {annotations.length > 0 && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full" role="img"
      aria-label={annotations.flatMap((item) => item.text ? [item.text] : []).join('. ') || 'Bildmarkierungen'}>
      <PhotoMarks marks={annotations} />
    </svg>}
  </div>
}
