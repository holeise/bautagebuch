export type Milestone = { title: string; date: string | null }

export type PublicProject = {
  name: string
  description: string
  phase: string
  progress: number | null
  milestones: Milestone[]
}

export type ProjectSettings = Omit<PublicProject, 'milestones'> & { is_published: boolean }

export type ProjectAdmin = {
  user_id: string
  email: string
  joined_at: string
  invitation_pending: boolean
}


export type VisitorScope = 'project' | 'upload'
export type VisitorInvite = {
  id: string
  project_id: string
  label: string
  scope: VisitorScope
  created_at: string
  expires_at: string | null
  revoked_at: string | null
}

type Table<Row, Update = never, Insert = never> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      visitor_invites: Table<
        VisitorInvite,
        { token_hash?: string; revoked_at?: string | null; expires_at?: string | null },
        { project_id: string; label: string; scope: VisitorScope; token_hash: string; expires_at: string | null }
      >
      project_milestones: Table<{ id: string; project_id: string; title: string; milestone_date: string | null; is_published: boolean }>
      projects: Table<{ id: string; slug: string; membership_version: number; created_at: string }>
      project_public_settings: Table<
        ProjectSettings & { project_id: string; updated_at: string },
        Partial<ProjectSettings>
      >
    }
    Views: Record<never, never>
    Functions: {
      exchange_visitor_invite: { Args: { p_token: string; p_secret: string }; Returns: VisitorScope | null }
      visitor_access: { Args: { p_secret: string }; Returns: VisitorScope | null }
      read_visitor_project: { Args: { p_secret: string }; Returns: PublicProject[] }
      list_project_admins: { Args: { p_project_id: string }; Returns: ProjectAdmin[] }
      add_project_admin: {
        Args: { p_project_id: string; p_email: string }
        Returns: 'added' | 'already_member' | 'missing_account'
      }
      remove_project_admin: {
        Args: { p_project_id: string; p_user_id: string }
        Returns: 'removed' | 'last_admin' | 'missing_member'
      }
    }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
