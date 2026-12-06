import type { ProjectDocument } from '../document-fields'
import type { BudgetEntry, BudgetPosition, BudgetSummary, BudgetTotals, InvoiceStatus } from '../budget-fields'
import type { Contact, ContactFields } from '../contact-fields'
import type { Helper, HelperWork, HelperWorkRow } from '../helper-fields'
import type { Annotation } from '../photo-annotations'
import type { GuestAsset, GuestMime, GuestPreview, GuestPreviewMime, GuestState } from '../guest-media-fields'
import type { Contribution } from '../contribution-fields'
import type { MediaCard, MediaRow } from '../media-fields'
import type { JournalCard, JournalDay, JournalDraft, PublishedDay } from '../journal-fields'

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


export type VisitorScope = 'project' | 'upload' | 'day'
export type VisitorInvite = {
  id: string
  project_id: string
  day_id: string | null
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
      project_documents: Table<ProjectDocument, Pick<ProjectDocument, 'state'>, Omit<ProjectDocument, 'state' | 'created_at'>>
      budget_settings: Table<{ project_id: string; limit_cents: number }, { limit_cents: number }, { project_id: string; limit_cents: number }>
      budget_positions: Table<BudgetPosition, Omit<BudgetPosition, 'id' | 'created_at' | 'project_id'>, Omit<BudgetPosition, 'id' | 'created_at'>>
      budget_entries: Table<BudgetEntry, Pick<BudgetEntry, 'reference' | 'entry_date' | 'due_date' | 'amount_cents'>, Omit<BudgetEntry, 'id' | 'created_at'>>
      contacts: Table<Contact, ContactFields, ContactFields & { project_id: string }>
      helpers: Table<Helper, Omit<Helper, 'id' | 'project_id' | 'created_at'>, Omit<Helper, 'id' | 'created_at'>>
      helper_work: Table<HelperWork, Pick<HelperWork, 'minutes' | 'activity'>, Omit<HelperWork, 'id' | 'created_at'>>
      helper_visibility: Table<{ project_id: string; share_totals: boolean }, { share_totals: boolean }, { project_id: string; share_totals: boolean }>
      guest_media: Table<GuestAsset>
      visitor_contributions: Table<Contribution,
        Pick<Contribution, 'day_id' | 'contribution_date' | 'author_name' | 'message' | 'status'>>
      project_media: Table<MediaRow,
        Partial<Pick<MediaRow, 'day_id' | 'preview_bytes' | 'status' | 'captured_on' | 'caption' | 'position' | 'is_published' | 'is_cover' | 'annotations'>>,
        Pick<MediaRow, 'id' | 'project_id' | 'day_id' | 'original_name' | 'original_mime' | 'original_bytes'>>
      journal_days: Table<JournalDay, JournalDraft, Pick<JournalDraft, 'title' | 'day_date'> & { project_id: string }>
      journal_publications: Table<PublishedDay & { project_id: string; published_version: number; published_at: string }>
      visitor_invites: Table<
        VisitorInvite,
        { token_hash?: string; revoked_at?: string | null; expires_at?: string | null },
        { project_id: string; label: string; scope: VisitorScope; token_hash: string; expires_at: string | null; day_id?: string | null }
      >
      project_milestones: Table<{ id: string; project_id: string; title: string; milestone_date: string | null; is_published: boolean }>
      projects: Table<{ id: string; slug: string; membership_version: number; created_at: string }>
      project_public_settings: Table<
        ProjectSettings & { project_id: string; updated_at: string },
        Partial<ProjectSettings>
      >
    }
    Views: {
      budget_summary: Table<BudgetSummary>
      budget_invoice_status: Table<InvoiceStatus>
      helper_work_report: Table<HelperWorkRow>
      approved_guest_media: Table<GuestPreview>
      published_media: Table<MediaCard & { project_id: string; day_date: string; position: number }>
    }
    Functions: {
      submit_visitor_contribution: {
        Args: { p_secret: string; p_id: string; p_day_id: string | null; p_date: string | null; p_name: string; p_message: string }
        Returns: 'saved' | 'invalid' | 'limited' | 'forbidden'
      }
      submit_visitor_contribution_with_media: {
        Args: { p_secret: string; p_id: string; p_day_id: string | null; p_date: string | null; p_name: string; p_message: string; p_assets: string[] }
        Returns: 'saved' | 'invalid' | 'limited' | 'forbidden'
      }
      reserve_guest_media: {
        Args: { p_secret: string; p_id: string; p_batch: string; p_name: string; p_mime: GuestMime; p_bytes: number }
        Returns: { project_id: string; state: GuestState; may_sign: boolean }[]
      }
      claim_guest_media: {
        Args: { p_secret: string; p_id: string; p_batch: string; p_operation: string }
        Returns: Pick<GuestAsset, 'project_id' | 'original_mime' | 'original_bytes' | 'state'>[]
      }
      complete_guest_media: {
        Args: { p_secret: string; p_id: string; p_operation: string; p_state: GuestState; p_mime: GuestPreviewMime | null; p_bytes: number | null }
        Returns: boolean
      }
      read_visitor_guest_media: {
        Args: { p_secret: string; p_day_id: string | null; p_asset: string | null }
        Returns: GuestPreview[]
      }
      claim_expired_guest_media: {
        Args: { p_project: string | null; p_operation: string }
        Returns: Pick<GuestAsset, 'id' | 'project_id'>[]
      }
      complete_guest_media_cleanup: { Args: { p_operation: string; p_assets: string[] }; Returns: number }
      read_visitor_contributions: { Args: { p_secret: string; p_day_id: string }; Returns: Pick<Contribution, 'id' | 'message'>[] }
      end_visitor_session: { Args: { p_secret: string }; Returns: undefined }
      admin_budget_totals: { Args: { p_project: string }; Returns: BudgetTotals[] }
      admin_helper_totals: { Args: { p_project: string }; Returns: { helper_count: number; minutes: number }[] }
      visitor_helper_totals: { Args: { p_secret: string }; Returns: { helper_count: number; minutes: number }[] }
      read_visitor_photo_annotations: { Args: { p_secret: string; p_ids: string[] }; Returns: { id: string; annotations: Annotation[] }[] }
      read_visitor_media: {
        Args: { p_secret: string; p_day_id: string | null; p_media_id: string | null; p_offset: number; p_limit: number }
        Returns: MediaCard[]
      }
      resolve_visitor_preview: { Args: { p_secret: string; p_media_id: string }; Returns: string | null }
      project_media_usage: { Args: { p_project_id: string }; Returns: number }
      count_visitor_media: { Args: { p_secret: string }; Returns: number }
      change_journal_publication: {
        Args: { p_project_id: string; p_day_id: string; p_version: number; p_publish: boolean }
        Returns: boolean
      }
      read_visitor_days: {
        Args: { p_secret: string; p_day_id: string | null; p_before: string | null; p_after: string | null; p_offset: number; p_limit: number; p_query: string | null; p_phase: string | null; p_trade: string | null }
        Returns: JournalCard[]
      }
      count_visitor_days: { Args: { p_secret: string }; Returns: number }
      read_visitor_day: { Args: { p_secret: string; p_day_id: string }; Returns: PublishedDay[] }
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
