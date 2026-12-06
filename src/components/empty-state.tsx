import type { LucideIcon } from 'lucide-react'

export function EmptyState({ icon: Icon, title, children }: {
  icon: LucideIcon
  title: string
  children?: React.ReactNode
}) {
  return (
    <div className="empty-state">
      <span className="tile-icon"><Icon size={20} strokeWidth={1.7} aria-hidden /></span>
      <div>
        <p className="font-semibold">{title}</p>
        {children && <div className="mt-1 text-sm text-muted">{children}</div>}
      </div>
    </div>
  )
}
