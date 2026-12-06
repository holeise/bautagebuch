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

type Table<Row, Update = never> = {
  Row: Row
  Insert: never
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      projects: Table<{ id: string; slug: string; membership_version: number; created_at: string }>
      project_public_settings: Table<
        ProjectSettings & { project_id: string; updated_at: string },
        Partial<ProjectSettings>
      >
    }
    Views: Record<never, never>
    Functions: {
      read_public_project: { Args: { p_slug: string }; Returns: PublicProject[] }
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
