import { ApiError } from "../api";
import type { RecordAttachment } from "../types";

export type AttachmentDraftStatus = "uploading" | "done" | "error";

export interface AttachmentDraftItem {
  uid: string;
  id?: number;
  file_path: string | null;
  file_name: string;
  status: AttachmentDraftStatus;
  error?: string;
  file?: File;
}

export type RecordWithAttachments = {
  attachments?: RecordAttachment[] | null;
  file_path?: string | null;
  file_name?: string | null;
};

export function normalizeRecordAttachments(record?: RecordWithAttachments | null): RecordAttachment[] {
  if (!record) return [];
  if (Array.isArray(record.attachments) && record.attachments.length > 0) {
    return record.attachments
      .filter((item): item is RecordAttachment => Boolean(item && typeof item.file_path === "string" && item.file_path.trim()))
      .map((item) => ({
        ...(typeof item.id === "number" ? { id: item.id } : {}),
        file_path: item.file_path,
        file_name: item.file_name || item.file_path.slice(item.file_path.lastIndexOf("/") + 1) || "附件",
      }));
  }
  if (record.file_path && record.file_path.trim()) {
    return [{
      file_path: record.file_path,
      file_name: record.file_name || record.file_path.slice(record.file_path.lastIndexOf("/") + 1) || "附件",
    }];
  }
  return [];
}

export function createDraftUid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function toAttachmentDrafts(record?: RecordWithAttachments | null): AttachmentDraftItem[] {
  return normalizeRecordAttachments(record).map((item, index) => ({
    uid: `existing-${item.id ?? index}-${item.file_path}`,
    id: item.id,
    file_path: item.file_path,
    file_name: item.file_name,
    status: "done",
  }));
}

export function hasBlockingAttachments(items: readonly AttachmentDraftItem[]): boolean {
  return items.some((item) => item.status === "uploading" || item.status === "error");
}

export function toSavedAttachments(items: readonly AttachmentDraftItem[]): RecordAttachment[] {
  const seen = new Set<string>();
  const result: RecordAttachment[] = [];
  for (const item of items) {
    if (item.status !== "done" || !item.file_path) continue;
    if (seen.has(item.file_path)) continue;
    seen.add(item.file_path);
    result.push({
      file_path: item.file_path,
      file_name: item.file_name,
    });
  }
  return result;
}

export function formatApiError(error: unknown): string {
  if (error instanceof ApiError) {
    return error.status ? `HTTP ${error.status}：${error.message || "请求失败"}` : error.message;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") return "请求超时，请重试";
    return error.message || "未知错误";
  }
  return String(error);
}
