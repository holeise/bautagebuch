export type ContributionStatus = 'pending' | 'approved' | 'rejected'
export const contributionLabels = { pending: 'Ungeprüft', approved: 'Freigegeben', rejected: 'Abgelehnt' }

export type Contribution = {
  id: string
  project_id: string
  invite_id: string | null
  day_id: string | null
  contribution_date: string
  author_name: string
  message: string
  status: ContributionStatus
  created_at: string
}
