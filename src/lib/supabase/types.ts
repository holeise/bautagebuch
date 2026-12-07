import type { CasaCard, CasaMedia } from '../casa-media'
import type { WebMode, WebVisibility } from '../web-visibility'
import type { ArchiveAsset, ArchiveClient, ArchiveCloudUpdate, ArchiveError, ArchiveIndicator, ArchiveJob, ArchiveMaintenance, ArchiveSettings, ArchiveStats } from '../archive-fields'
import type { WeatherReading, WeatherSource } from '../weather-fields'
import type { Defect, DefectHistory, DefectPhoto } from '../defect-fields'
import type { ProjectTask } from '../schedule-fields'
import type { Meeting } from '../meeting-fields'
import type { ContactAttachment, ProjectDocument } from '../document-fields'
import type { BudgetEntry, BudgetPosition, BudgetSummary, BudgetTotals, InvoiceStatus } from '../budget-fields'
import type { Contact, ContactFields, ContactInformation, ContactInformationFields } from '../contact-fields'
import type { Helper, HelperAttendance, HelperAttendanceRow, HelperHours, HelperWork, HelperWorkRow } from '../helper-fields'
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
      project_weather_settings: Table<{ project_id: string; latitude: number; longitude: number; provider_enabled: boolean },
        { latitude: number; longitude: number; provider_enabled: boolean },
        { project_id: string; latitude: number; longitude: number; provider_enabled: boolean }>
      day_weather: Table<WeatherReading & { project_id: string; day_id: string; weather_date: string; updated_at: string }>
      web_publication: Table<WebVisibility & { project_id: string }>
      web_days: Table<{ project_id: string; day_id: string; published_version: number }>
      web_photos: Table<{ project_id: string; id: string; day_id: string; caption: string }>
      web_guest_media: Table<{ project_id: string; id: string; day_id: string }>
      archive_assets: Table<ArchiveAsset>
      archive_clients: Table<ArchiveClient, { revoked_at: string }, { project_id: string; name: string; secret_hash: string }>
      archive_settings: Table<ArchiveSettings, Omit<ArchiveSettings, 'project_id'>, ArchiveSettings>
      defects: Table<Defect, Omit<Defect, 'id' | 'project_id' | 'created_at' | 'updated_at'>, Omit<Defect, 'id' | 'created_at' | 'updated_at'>>
      defect_history: Table<DefectHistory>
      defect_photos: Table<DefectPhoto, Pick<DefectPhoto, 'stage'>, Omit<DefectPhoto, 'created_at'>>
      meetings: Table<Meeting, Pick<Meeting, 'notes' | 'sketch' | 'background_id'>, Pick<Meeting, 'project_id' | 'title' | 'meeting_date'>>
      meeting_contacts: Table<{ project_id: string; meeting_id: string; contact_id: string }>
      task_dependencies: Table<{ project_id: string; task_id: string; predecessor_id: string; created_at: string },
        never, { project_id: string; task_id: string; predecessor_id: string }>
      project_tasks: Table<ProjectTask, Omit<ProjectTask, 'project_id' | 'id' | 'created_at'>, Omit<ProjectTask, 'id' | 'created_at'>>
      project_documents: Table<ProjectDocument, Pick<ProjectDocument, 'state'>, Omit<ProjectDocument, 'state' | 'created_at'>>
      budget_settings: Table<{ project_id: string; limit_cents: number }, { limit_cents: number }, { project_id: string; limit_cents: number }>
      budget_positions: Table<BudgetPosition, Omit<BudgetPosition, 'id' | 'created_at' | 'project_id'>, Omit<BudgetPosition, 'id' | 'created_at'>>
      budget_entries: Table<BudgetEntry, Pick<BudgetEntry, 'reference' | 'entry_date' | 'due_date' | 'amount_cents'>, Omit<BudgetEntry, 'id' | 'created_at'>>
      contacts: Table<Contact, ContactFields, ContactFields & { project_id: string }>
      contact_information: Table<ContactInformation, ContactInformationFields, ContactInformationFields & { project_id: string; contact_id: string }>
      contact_document_links: Table<{ project_id: string; contact_id: string; document_id: string; created_at: string }>
      helpers: Table<Helper, Partial<Omit<Helper, 'id' | 'project_id' | 'created_at'>>, Pick<Helper, 'project_id' | 'name'> &
        Partial<Pick<Helper, 'contact' | 'notes' | 'skills' | 'portrait_id'>>>
      helper_work: Table<HelperWork>
      helper_attendance: Table<HelperAttendance>
      helper_work_archive: Table<HelperWorkRow & { created_at: string }>
      helper_visibility: Table<{ project_id: string; share_totals: boolean }, { share_totals: boolean }, { project_id: string; share_totals: boolean }>
      guest_media: Table<GuestAsset>
      visitor_contributions: Table<Contribution,
        Partial<Pick<Contribution, 'day_id' | 'contribution_date' | 'author_name' | 'message' | 'status'>>>
      project_media: Table<MediaRow & { share_with_day: boolean; day_cover_requested: boolean },
        Partial<Pick<MediaRow, 'day_id' | 'preview_bytes' | 'status' | 'captured_on' | 'caption' | 'position' | 'is_published' | 'is_cover' | 'annotations'>>,
        Pick<MediaRow, 'id' | 'project_id' | 'day_id' | 'original_name' | 'original_mime' | 'original_bytes'> & { resumable?: boolean; share_with_day?: boolean }>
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
      contact_directory: Table<Contact & { search_terms: string; company_sort: string; person_sort: string | null; trade_sort: string | null }>
      contact_attachments: Table<ContactAttachment>
      budget_summary: Table<BudgetSummary>
      budget_invoice_status: Table<InvoiceStatus>
      helper_attendance_report: Table<HelperAttendanceRow>
      helper_work_report: Table<HelperWorkRow>
      guest_gallery: Table<GuestPreview & { day_date: string }>
      approved_guest_media: Table<GuestPreview>
      published_media: Table<MediaCard & { project_id: string; day_date: string; position: number }>
    }
    Functions: {
      attach_contact_document: { Args: {
        p_project: string; p_contact: string; p_document: string | null; p_sha: string | null; p_size: number | null
      }; Returns: string | null }
      detach_contact_document: { Args: { p_project: string; p_contact: string; p_document: string }; Returns: boolean }
      prepare_unlinked_document_removal: { Args: { p_project: string; p_document: string; p_cancel: boolean }; Returns: string }
      save_web_mode: { Args: { p_project: string; p_mode: WebMode; p_home: boolean; p_gallery: boolean; p_confirm: boolean }; Returns: boolean }
      share_web_content: { Args: { p_project: string; p_kind: 'day' | 'photo' | 'guest'; p_id: string; p_share: boolean; p_confirm: boolean }; Returns: boolean }
      web_access: { Args: { p_slug: string }; Returns: WebVisibility[] }
      read_web_dashboard: { Args: { p_slug: string }; Returns: PublicProject[] }
      read_web_days: { Args: { p_slug: string; p_before: string | null; p_after: string | null; p_offset: number; p_limit: number;
        p_query: string | null; p_phase: string | null; p_trade: string | null }; Returns: JournalCard[] }
      read_web_day: { Args: { p_slug: string; p_day: string }; Returns: PublishedDay[] }
      read_web_media: { Args: { p_slug: string; p_day: string | null; p_kind: 'photo' | 'guest'; p_offset: number; p_limit: number };
        Returns: (MediaCard & { preview_mime: GuestPreviewMime })[] }
      web_counts: { Args: { p_slug: string }; Returns: { days: number; photos: number; guests: number }[] }
      resolve_web_preview: { Args: { p_slug: string; p_id: string; p_kind: 'photo' | 'guest' }; Returns: { project_id: string; preview_mime: GuestPreviewMime }[] }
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
      visitor_guest_gallery: {
        Args: { p_secret: string; p_offset: number; p_limit: number }
        Returns: Omit<GuestPreview, 'project_id'>[]
      }
      count_visitor_guest_gallery: { Args: { p_secret: string }; Returns: number }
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
      project_storage_account: { Args: { p_project: string }; Returns: { registered: number; committed: number }[] }
      save_guest_annotations: { Args: { p_project: string; p_asset: string; p_annotations: Annotation[]; p_confirm: boolean }; Returns: boolean }
      read_guest_annotations: { Args: { p_secret: string; p_ids: string[] }; Returns: { id: string; annotations: Annotation[] }[] }
      expired_admin_uploads: { Args: { p_project: string }; Returns: { kind: 'photo' | 'document' | 'restore'; id: string; operation: string | null }[] }
      finish_expired_admin_upload: { Args: { p_project: string; p_kind: string; p_asset: string; p_operation: string | null }; Returns: boolean }
      archive_photo_quality: { Args: { p_project: string }; Returns: number }
      record_archive_checksum: { Args: { p_project: string; p_kind: string; p_source: string; p_sha: string }; Returns: boolean }
      archive_cloud_checklist: { Args: { p_secret: string }; Returns: { id: string; path: string }[] | null }
      archive_report_cloud_status: { Args: { p_secret: string; p_updates: ArchiveCloudUpdate[] }; Returns: number | null }
      archive_claim: { Args: { p_secret: string }; Returns: ArchiveJob[] }
      archive_prepare: { Args: { p_secret: string; p_id: string; p_lease: string; p_sha: string; p_path: string }; Returns: boolean }
      archive_result: {
        Args: { p_secret: string; p_id: string; p_lease: string; p_sha: string | null; p_cloud: ArchiveIndicator | null; p_error: ArchiveError | null }
        Returns: boolean
      }
      confirm_archive_copy: { Args: { p_project: string; p_id: string; p_sha: string }; Returns: boolean }
      archive_admin_retry: { Args: { p_project: string; p_id: string }; Returns: boolean }
      archive_admin_stats: { Args: { p_project: string }; Returns: ArchiveStats[] }
      archive_begin_maintenance: { Args: { p_project: string; p_id: string; p_operation: 'remove' | 'restore' }; Returns: ArchiveMaintenance[] }
      archive_finish_maintenance: { Args: { p_project: string; p_id: string; p_operation: string; p_result: 'online' | 'archive_only' }; Returns: boolean }
      archive_get_restore: { Args: { p_project: string; p_id: string; p_operation: string }; Returns: Omit<ArchiveMaintenance, 'operation' | 'lease_ends'>[] }
      save_day_weather: {
        Args: { p_project: string; p_day: string; p_version: number; p_condition: string; p_temperature: number | null;
          p_precipitation: number | null; p_wind: number | null; p_source: WeatherSource; p_summary: string }
        Returns: boolean
      }
      reserve_assistant_request: { Args: { p_project: string; p_limit: number }; Returns: boolean }
      save_meeting_detail: {
        Args: { p_project: string; p_id: string; p_title: string; p_date: string; p_time: string | null;
          p_company: string; p_trade: string; p_participants: string; p_contacts: string[] }
        Returns: boolean
      }
      admin_budget_totals: { Args: { p_project: string }; Returns: BudgetTotals[] }
      admin_helper_totals: { Args: { p_project: string }; Returns: { helper_count: number; minutes: number }[] }
      save_journal_with_attendance: { Args: {
        p_project: string; p_day: string; p_version: number; p_draft: JournalDraft; p_helpers: string[]
      }; Returns: number | null }
      save_journal_with_helper_hours: { Args: {
        p_project: string; p_day: string; p_version: number; p_draft: JournalDraft; p_hours: HelperHours
      }; Returns: number | null }
      read_visitor_day_helpers: { Args: { p_secret: string; p_day: string }; Returns: { name: string }[] }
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
      ensure_mobile_draft: { Args: { p_project: string; p_day: string; p_date: string; p_title: string }; Returns: number | null }
      edit_day_media: { Args: { p_project: string; p_day: string; p_media: string; p_operation: string; p_caption: string | null }; Returns: boolean }
      publish_mobile_day: { Args: { p_project: string; p_day: string; p_version: number }; Returns: boolean }
      read_casa_gallery: { Args: {
        p_slug: string; p_secret: string | null; p_day: string | null; p_kind: string | null; p_source: string | null; p_offset: number; p_limit: number
      }; Returns: CasaMedia[] }
      read_casa_day_cards: { Args: { p_slug: string; p_secret: string | null; p_days: string[] }; Returns: CasaCard[] }
      read_shared_invite: { Args: { p_project: string }; Returns: { id: string; seed: string; revoked_at: string | null }[] }
      manage_shared_invite: { Args: { p_project: string; p_operation: string; p_seed: string | null; p_hash: string | null }; Returns: boolean }
      visitor_is_shared: { Args: { p_secret: string }; Returns: boolean }
      read_day_contributions: { Args: { p_secret: string; p_day: string }; Returns: {
        id: string; message: string; author_name: string | null; contribution_date: string
        assets: { id: string; preview_mime: "image/webp" | "video/mp4" }[]
      }[] }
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
