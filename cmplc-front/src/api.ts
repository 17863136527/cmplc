import { AUTH_COOKIE_NAME, clearAuthCookie, getCookieToken, isDevLoginEnabled } from "./devLogin";
import type {
  AttachmentRecordKind,
  Certificate,
  CertificateBundleExportReport,
  CertificateBundleExportMode,
  CertificateLinksUpdateResult,
  CertificateNumberCheck,
  CertificateNumberConflictGroup,
  CertificateLink,
  CertificateType,
  ExportPackageReport,
  AnnualReviewRecord,
  ImportPackageReport,
  OperationLog,
  PlaceholderComponentInput,
  PlatformItem,
  PlatformType,
  RecordAttachment,
  Regulation,
  TirePairing,
} from "./types";

const API_PREFIX = import.meta.env.VITE_API_PREFIX || "/api";

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

const pendingFiles = new Map<string, File>();
let pendingImport: File | null = null;

export function stagePendingFile(file: File): string {
  const token = `pending:${crypto.randomUUID()}`;
  pendingFiles.set(token, file);
  return token;
}

function apiUrl(path: string) {
  return `${API_PREFIX}${path}`;
}

export function redirectToLogin() {
  if (import.meta.env.DEV && import.meta.env.VITE_DEV_BYPASS_AUTH === "true") return;
  if (isDevLoginEnabled()) {
    clearAuthCookie();
    window.location.assign(`${window.location.origin}${window.location.pathname}`);
    return;
  }
  const redirectUrl = encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`);
  window.location.href = `${window.location.origin}/portal/login?redirect=${redirectUrl}`;
}

async function parseError(response: Response) {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string" && body.detail.trim()) return body.detail;
    if (typeof body?.msg === "string" && body.msg.trim()) return body.msg;
    if (typeof body?.message === "string" && body.message.trim()) return body.message;
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }
  return response.statusText || `HTTP ${response.status}`;
}

function applyAuth(headers: Headers) {
  const token = getCookieToken(AUTH_COOKIE_NAME);
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
}

async function request<T>(path: string, init: RequestInit = {}, redirectOn401 = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  applyAuth(headers);
  const response = await fetch(apiUrl(path), { ...init, headers, credentials: "include" });
  if (response.status === 401) {
    if (redirectOn401) redirectToLogin();
    throw new ApiError(401, "未登录");
  }
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

function decodeReport(header: string | null): Record<string, unknown> {
  if (!header) return {};
  const bytes = Uint8Array.from(atob(header), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}

async function download(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  applyAuth(headers);
  const response = await fetch(apiUrl(path), { ...init, headers, credentials: "include" });
  if (response.status === 401) {
    redirectToLogin();
    throw new ApiError(401, "未登录");
  }
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  const report = decodeReport(response.headers.get("X-Cmplc-Report"));
  const disposition = response.headers.get("Content-Disposition") || "";
  const matched = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const filename = matched ? decodeURIComponent(matched[1]) : String(report.package_path || "download");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return { filename, report };
}

function pickFile(accept: string) {
  return new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export const api = {
  getEacCategoryTags: () => request<string[]>("/certificate-category-tags?kind=eac"),
  getPlatforms: () => request<PlatformItem[]>("/platforms"),
  addPlatform: (name: string, platformType: PlatformType) =>
    request<PlatformItem>("/platforms", { method: "POST", body: JSON.stringify({ name, platform_type: platformType }) }),
  deletePlatform: (id: number) => request<void>(`/platforms/${id}`, { method: "DELETE" }),
  saveAttachment: async (
    recordKind: AttachmentRecordKind,
    recordId: number,
    options?: { attachmentId?: number; filePath?: string },
  ) => {
    const params = new URLSearchParams({ kind: recordKind, record_id: String(recordId) });
    if (typeof options?.attachmentId === "number") params.set("attachment_id", String(options.attachmentId));
    if (options?.filePath) params.set("file_path", options.filePath);
    const result = await download(`/attachments/record?${params.toString()}`);
    return result.filename;
  },
  exportCertificateBundle: async (certificateId: number, mode: CertificateBundleExportMode = "files") => {
    const result = await download(`/exports/bundles/${certificateId}?mode=${mode}`);
    return { ...(result.report as unknown as CertificateBundleExportReport), package_path: result.filename };
  },
  getOperationLogs: (action?: string) =>
    request<OperationLog[]>(`/operation-logs${action ? `?action=${encodeURIComponent(action)}` : ""}`),
  previewAttachment: async (filePath: string) => {
    const headers = new Headers();
    applyAuth(headers);
    const response = await fetch(apiUrl(`/attachments/preview?file_path=${encodeURIComponent(filePath)}`), { headers, credentials: "include" });
    if (response.status === 401) redirectToLogin();
    if (!response.ok) throw new ApiError(response.status, await parseError(response));
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const matched = /filename\*=UTF-8''([^;]+)/.exec(disposition);
    return {
      url: URL.createObjectURL(blob),
      mime: blob.type,
      fileName: matched ? decodeURIComponent(matched[1]) : filePath.slice(filePath.lastIndexOf("/") + 1),
    };
  },
  downloadAttachmentByPath: async (filePath: string, fileName?: string | null) => {
    const params = new URLSearchParams({ file_path: filePath });
    if (fileName) params.set("file_name", fileName);
    return (await download(`/attachments/content?${params.toString()}`)).filename;
  },
  openAttachment: async (filePath: string) => {
    const headers = new Headers();
    applyAuth(headers);
    const response = await fetch(apiUrl(`/attachments/content?file_path=${encodeURIComponent(filePath)}`), { headers, credentials: "include" });
    if (response.status === 401) redirectToLogin();
    if (!response.ok) throw new ApiError(response.status, await parseError(response));
    const url = URL.createObjectURL(await response.blob());
    window.open(url, "_blank", "noopener");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  selectFile: async () => null as [string, string] | null,
  getCertificateTypes: () => request<CertificateType[]>("/certificate-types"),
  getAnnualReviewRecords: () => request<AnnualReviewRecord[]>("/annual-reviews"),
  addAnnualReviewRecord: (record: AnnualReviewRecord) => request<number>("/annual-reviews", { method: "POST", body: JSON.stringify(record) }),
  updateAnnualReviewRecord: (record: AnnualReviewRecord) => request<void>(`/annual-reviews/${record.id}`, { method: "PUT", body: JSON.stringify(record) }),
  deleteAnnualReviewRecord: (id: number) => request<void>(`/annual-reviews/${id}`, { method: "DELETE" }),
  getCertificates: () => request<Certificate[]>("/certificates"),
  checkCertificateNumber: (number: string, excludeId: number | null) => {
    const params = new URLSearchParams({ number });
    if (excludeId !== null) params.set("exclude_id", String(excludeId));
    return request<CertificateNumberCheck>(`/certificates/number-check?${params.toString()}`);
  },
  getCertificateNumberConflicts: () => request<CertificateNumberConflictGroup[]>("/certificates/number-conflicts"),
  getCertificateLinks: () => request<CertificateLink[]>("/certificate-links"),
  getTirePairings: () => request<TirePairing[]>("/tire-pairings"),
  getRegulations: () => request<Regulation[]>("/regulations"),
  uploadAttachment: async (file: File): Promise<RecordAttachment> => {
    const form = new FormData();
    form.append("file", file);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 120_000);
    try {
      const result = await request<{ file_path: string; file_name?: string | null }>(
        "/attachments",
        { method: "POST", body: form, signal: controller.signal },
      );
      return {
        file_path: result.file_path,
        file_name: result.file_name || file.name,
      };
    } finally {
      window.clearTimeout(timer);
    }
  },
  copyFileToAttachments: async (srcPath: string) => {
    const file = pendingFiles.get(srcPath);
    if (!file) throw new Error("请重新选择附件");
    const form = new FormData();
    form.append("file", file);
    const result = await request<{ file_path: string }>("/attachments", { method: "POST", body: form });
    pendingFiles.delete(srcPath);
    return result.file_path;
  },
  addCertificate: (c: Certificate) => request<number>("/certificates", { method: "POST", body: JSON.stringify(c) }),
  updateCertificate: (c: Certificate) => request<void>(`/certificates/${c.id}`, { method: "PUT", body: JSON.stringify(c) }),
  deleteCertificate: (id: number) => request<void>(`/certificates/${id}`, { method: "DELETE" }),
  batchDeleteCertificates: (ids: number[]) => request<{ deleted: number }>("/certificates/batch-delete", { method: "POST", body: JSON.stringify({ ids }) }),
  updateCertificateLinks: (
    wholeCertificateId: number,
    componentCertificateIds: number[],
    placeholderComponents: PlaceholderComponentInput[] = [],
  ) =>
    request<CertificateLinksUpdateResult | void>(`/certificates/${wholeCertificateId}/links`, {
      method: "PUT",
      body: JSON.stringify({
        component_certificate_ids: componentCertificateIds,
        placeholder_components: placeholderComponents,
      }),
    }),
  updateCertificateParentLinks: (componentCertificateId: number, wholeCertificateIds: number[]) =>
    request<void>(`/certificates/${componentCertificateId}/parent-links`, { method: "PUT", body: JSON.stringify({ whole_certificate_ids: wholeCertificateIds }) }),
  updateTirePairing: (tireCertificateId: number, pairedTireCertificateId: number | null) =>
    request<void>(`/certificates/${tireCertificateId}/tire-pairing`, { method: "PUT", body: JSON.stringify({ paired_tire_certificate_id: pairedTireCertificateId }) }),
  addRegulation: (r: Regulation) => request<number>("/regulations", { method: "POST", body: JSON.stringify(r) }),
  updateRegulation: (r: Regulation) => request<void>(`/regulations/${r.id}`, { method: "PUT", body: JSON.stringify(r) }),
  deleteRegulation: (id: number) => request<void>(`/regulations/${id}`, { method: "DELETE" }),
  batchDeleteRegulations: (ids: number[]) => request<{ deleted: number }>("/regulations/batch-delete", { method: "POST", body: JSON.stringify({ ids }) }),
  addCertificateType: (ct: CertificateType) => request<number>("/certificate-types", { method: "POST", body: JSON.stringify(ct) }),
  updateCertificateType: (ct: CertificateType) => request<void>(`/certificate-types/${ct.id}`, { method: "PUT", body: JSON.stringify(ct) }),
  deleteCertificateType: (id: number) => request<void>(`/certificate-types/${id}`, { method: "DELETE" }),
  updateCertificatesOrder: (ids: number[]) => request<void>("/certificates/order", { method: "PUT", body: JSON.stringify({ ids }) }),
  updateRegulationsOrder: (ids: number[]) => request<void>("/regulations/order", { method: "PUT", body: JSON.stringify({ ids }) }),
  selectExportPackageFile: async () => "browser-download",
  exportSelectionPackage: async (_destPath: string, certificateIds: number[], regulationIds: number[]) => {
    const result = await download("/exports/selection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ certificate_ids: certificateIds, regulation_ids: regulationIds }),
    });
    return { ...(result.report as unknown as ExportPackageReport), package_path: result.filename };
  },
  selectExportRelationCsvFile: async (_certificateName?: string) => "browser-download",
  exportCertificateRelationCsv: async (certificateId: number, _destPath?: string) => (await download(`/exports/relations/${certificateId}`)).filename,
  selectExportCertificateLedgerCsvFile: async () => "browser-download",
  exportCertificateLedgerCsv: async (certificateIds: number[], _destPath?: string) => (await download("/exports/ledger", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: certificateIds }),
  })).filename,
  selectImportPackageFile: async () => {
    pendingImport = await pickFile(".tcbackup,.zip,application/zip");
    return pendingImport ? pendingImport.name : null;
  },
  importPackageIncremental: async (_packagePath?: string) => {
    if (!pendingImport) throw new Error("请选择分享包");
    const form = new FormData();
    form.append("file", pendingImport);
    const report = await request<ImportPackageReport>("/imports/selection", { method: "POST", body: form });
    pendingImport = null;
    return report;
  },
};

export type CurrentUser = {
  user_id: string;
  username: string;
  name: string;
  department: string;
  can_edit: boolean;
};

export const fetchCurrentUser = () => request<CurrentUser>("/me", {}, false);
