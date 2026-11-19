import type { AnnualReviewPolicy, BusinessType, Certificate, CertificateRole, CertificateType } from "../types";
import { isEacCertificateType, isEmarkCertificateType, isRopsCertificateType, isWholeCertificateCategory, resolveCertificateCategoryForType } from "./certificates";
import { addMonthsClamped } from "./annualReview";
import { formatLocalDate } from "../utils/date";

export type CertificateFormState = {
  name: string;
  number: string;
  type_id: string;
  category: string;
  business_type: BusinessType | "";
  certificate_role: CertificateRole | "";
  issue_date: string;
  expiry_date: string;
  is_perpetual: boolean;
  annual_review_policy: AnnualReviewPolicy;
  annual_review_anchor_date: string;
  annual_review_interval_months: string;
  annual_review_reminder_days: string;
  notes: string;
  platform: string;
  manufacturer: string;
  component_type: string;
  component_detail: string;
  model_type: string;
  model_variant: string;
  rops_kind: string;
  tire_code: string;
  tire_ply_rating: string;
  file_path: string | null;
  file_name: string | null;
  temp_src_path: string | null;
  related_component_ids: number[];
  parent_whole_ids: number[];
  paired_tire_id: string;
};

export const createCertificateForm = (
  certificate?: Certificate | null,
  relations?: { relatedComponentIds: number[]; parentWholeIds: number[]; pairedTireId?: number },
): CertificateFormState => ({
  name: certificate?.name ?? "",
  number: certificate?.number ?? "",
  type_id: certificate?.type_id.toString() ?? "",
  category: certificate?.category ?? "整车认证",
  business_type: certificate?.business_type ?? "",
  certificate_role: certificate?.certificate_role ?? (
    certificate && isEacCertificateType({ kind: certificate.type_kind || "", name: certificate.type_name || "" })
      ? (isWholeCertificateCategory(certificate.category) ? "whole" : "component") : ""
  ),
  issue_date: certificate?.issue_date ?? "",
  expiry_date: certificate?.expiry_date ?? "",
  is_perpetual: certificate?.expiry_date === null,
  annual_review_policy: certificate?.annual_review_policy ?? "inherit",
  annual_review_anchor_date: certificate?.annual_review_anchor_date ?? "",
  annual_review_interval_months: certificate?.annual_review_interval_months?.toString() ?? "12",
  annual_review_reminder_days: certificate?.annual_review_reminder_days?.toString() ?? "90",
  notes: certificate?.notes ?? "",
  platform: certificate?.platform ?? "",
  manufacturer: certificate?.manufacturer ?? "",
  component_type: certificate?.component_type ?? "",
  component_detail: certificate?.component_detail ?? "",
  model_type: certificate?.model_type ?? "",
  model_variant: certificate?.model_variant ?? "",
  rops_kind: certificate?.rops_kind ?? "",
  tire_code: certificate?.tire_code ?? "",
  tire_ply_rating: certificate?.tire_ply_rating ?? "",
  file_path: certificate?.file_path ?? null,
  file_name: certificate?.file_name ?? null,
  temp_src_path: null,
  related_component_ids: relations?.relatedComponentIds ?? [],
  parent_whole_ids: relations?.parentWholeIds ?? [],
  paired_tire_id: relations?.pairedTireId?.toString() ?? "",
});

export const applyCertificateTypeChange = (
  form: CertificateFormState,
  typeId: string,
  certificateTypes: CertificateType[],
  now = new Date(),
  isEditing = false,
): CertificateFormState => {
  if (!typeId) return { ...form, type_id: "" };
  const type = certificateTypes.find((item) => item.id === Number(typeId));
  const isEmark = isEmarkCertificateType(type);
  const isRops = isRopsCertificateType(type);
  const isEac = isEacCertificateType(type);
  const wasEac = isEacCertificateType(certificateTypes.find((item) => item.id === Number(form.type_id)));
  const isPerpetual = type?.default_validity_months === null;

  // 编辑已有记录时只换类型，不动分类、日期和已填写的专属字段，避免历史数据被静默清空
  if (isEditing) {
    return {
      ...form,
      type_id: typeId,
      certificate_role: isEac && !form.certificate_role
        ? (isWholeCertificateCategory(form.category) ? "whole" : "component")
        : form.certificate_role,
    };
  }

  const issueDate = formatLocalDate(now);
  const expiryDate = addMonthsClamped(issueDate, type?.default_validity_months ?? 0);
  const category = isEac ? "" : resolveCertificateCategoryForType(wasEac ? "整车认证" : form.category, isEmark);

  return {
    ...form,
    type_id: typeId,
    category,
    certificate_role: "",
    issue_date: issueDate,
    expiry_date: isPerpetual ? "" : expiryDate ?? "",
    is_perpetual: isPerpetual,
    component_type: "",
    component_detail: "",
    manufacturer: "",
    model_type: "",
    model_variant: "",
    rops_kind: isRops ? form.rops_kind : "",
    tire_code: "",
    tire_ply_rating: "",
    paired_tire_id: "",
    related_component_ids: isWholeCertificateCategory(category) ? form.related_component_ids : [],
    parent_whole_ids: isWholeCertificateCategory(category) ? [] : form.parent_whole_ids,
  };
};

export const toCertificatePayload = (
  form: CertificateFormState,
  editingCertificate: Certificate | null,
  filePath: string | null,
): Certificate => ({
  id: editingCertificate?.id,
  name: form.name.trim(),
  number: form.number.trim(),
  type_id: Number(form.type_id),
  category: form.category,
  business_type: form.business_type || null,
  certificate_role: form.certificate_role || null,
  issue_date: form.issue_date || null,
  expiry_date: form.is_perpetual ? null : form.expiry_date || null,
  annual_review_policy: form.annual_review_policy,
  annual_review_anchor_date: form.annual_review_policy === "custom"
    ? form.annual_review_anchor_date || null
    : null,
  annual_review_interval_months: form.annual_review_policy === "custom"
    ? parseInt(form.annual_review_interval_months) || null
    : null,
  annual_review_reminder_days: form.annual_review_policy === "custom"
    ? Number.parseInt(form.annual_review_reminder_days)
    : null,
  file_path: filePath,
  file_name: form.file_name,
  notes: form.notes || null,
  platform: form.platform || null,
  manufacturer: form.manufacturer || null,
  component_type: form.component_type || null,
  component_detail: form.component_detail || null,
  // 表单值来自记录本身，保存即原样写回；不再按类型名称清空已有字段
  model_type: form.model_type.trim() || null,
  model_variant: form.model_variant.trim() || null,
  rops_kind: form.rops_kind.trim() || null,
  tire_code: form.tire_code.trim() || null,
  tire_ply_rating: form.tire_ply_rating.trim() || null,
  sort_order: editingCertificate?.sort_order ?? null,
});
