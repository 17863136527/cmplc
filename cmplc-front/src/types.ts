export interface CertificateType {
  id?: number;
  name: string;
  // 稳定业务标记包含 emark、rops、eac，空字符串表示普通类型，改名时保留标记
  kind: string;
  default_validity_months: number | null;
  reminder_days: number;
  annual_review_enabled: boolean;
  annual_review_interval_months: number;
  annual_review_reminder_days: number;
}

export type PlatformType = "拖拉机" | "收获机" | "零部件";

export interface PlatformItem {
  id: number;
  name: string;
  sort_order: number;
  platform_type: PlatformType;
  certificate_count: number;
}

export type AnnualReviewPolicy = "inherit" | "custom" | "disabled";
export type BusinessType = "收获机" | "拖拉机";
export type CertificateRole = "whole" | "component";
export type AnnualReviewStatusKind = "disabled" | "normal" | "due_soon" | "overdue" | "missing_date";

export interface RecordAttachment {
  id?: number;
  file_path: string;
  file_name: string;
}

export interface Certificate {
  id?: number;
  name: string;
  number: string;
  type_id: number;
  type_name?: string;
  type_kind?: string;
  category: string;
  business_type?: BusinessType | null;
  certificate_role?: CertificateRole | null;
  issue_date: string | null;
  expiry_date: string | null;
  annual_review_policy: AnnualReviewPolicy;
  annual_review_anchor_date: string | null;
  annual_review_interval_months: number | null;
  annual_review_reminder_days: number | null;
  file_path: string | null;
  file_name: string | null;
  attachments?: RecordAttachment[];
  notes: string | null;
  platform?: string | null;
  manufacturer?: string | null;
  component_type?: string | null;
  component_detail?: string | null;
  model_type?: string | null;
  model_variant?: string | null;
  rops_kind?: string | null;
  tire_code?: string | null;
  tire_ply_rating?: string | null;
  is_placeholder?: boolean;
  sort_order?: number | null;
  created_at?: string;
  created_by_name?: string | null;
  created_by_username?: string | null;
}

export interface AnnualReviewRecord {
  id?: number;
  certificate_id: number;
  scheduled_due_date: string;
  completed_date: string;
  notes: string | null;
  attachments?: RecordAttachment[];
  created_at?: string | null;
}

export interface Regulation {
  id?: number;
  title: string;
  region: string;
  category: string;
  file_path: string | null;
  file_name: string | null;
  attachments?: RecordAttachment[];
  description: string | null;
  sort_order?: number | null;
  created_at?: string;
  created_by_name?: string | null;
  created_by_username?: string | null;
}

export type OperationAction = "upload" | "download" | "delete" | "preview";

export interface OperationLog {
  id: number;
  user_id: string | null;
  username: string | null;
  name: string | null;
  action: OperationAction;
  target_kind: string;
  target_id: number | null;
  target_name: string | null;
  detail: string | null;
  created_at: string | null;
}

export interface CertificateLink {
  whole_certificate_id: number;
  component_certificate_id: number;
}

export interface CertificateNumberCandidate {
  id: number;
  name: string;
  number: string;
  certificate_type: string;
  is_placeholder?: boolean;
  parent_whole_ids?: number[];
  parent_whole_names?: string[];
}

export interface PlaceholderComponentInput {
  number: string;
  component_type?: string | null;
}

export interface CertificateLinksUpdateResult {
  created_placeholders?: Array<{ id: number; number: string; name: string }>;
  linked_existing?: Array<{ id: number; number: string; name: string }>;
}

export interface CertificateNumberCheck {
  exact_matches: CertificateNumberCandidate[];
  similar_candidates: CertificateNumberCandidate[];
}

export interface CertificateNumberConflictGroup {
  normalized_number: string;
  certificates: CertificateNumberCandidate[];
}

export interface TirePairing {
  tire_certificate_id: number;
  paired_tire_certificate_id: number;
}

export interface ExportPackageReport {
  package_path: string;
  certificates_exported: number;
  regulations_exported: number;
  attachments_exported: number;
  annual_review_records_exported: number;
  missing_attachments: string[];
}

export type AttachmentRecordKind = "certificate" | "regulation" | "annual_review";

export type CertificateBundleExportMode = "files" | "list";

export interface CertificateBundleExportReport {
  export_mode: CertificateBundleExportMode;
  package_path: string;
  certificates_exported: number;
  certificates_without_attachments: number;
  attachments_exported: number;
  missing_attachments: string[];
}

export interface ImportPackageReport {
  certificates_imported: number;
  certificates_skipped: number;
  regulations_imported: number;
  regulations_skipped: number;
  certificate_types_created: number;
  attachments_imported: number;
  annual_review_records_imported: number;
  annual_review_records_skipped: number;
  missing_attachments: string[];
  skipped_items: string[];
  pre_import_backup_path: string;
}

export interface FullBackupExportReport {
  backup_path: string;
  attachments_exported: number;
}

export interface FullBackupImportReport {
  pre_import_backup_path: string;
  attachments_imported: number;
}

export interface FactoryResetReport {
  backup_path: string;
  attachments_removed: number;
}
