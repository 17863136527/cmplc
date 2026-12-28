import { useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import { api } from "../api";
import type { CertificateFormState } from "../domain/certificateForm";
import type { RegulationFormState } from "../components/RegulationFormModal";
import type { AnnualReviewDraft } from "./useAnnualReviewWorkflows";
import type { ToastKind } from "../components/ToastViewport";
import { createDraftUid, formatApiError, type AttachmentDraftItem } from "../utils/attachments";

type Notify = (kind: ToastKind, title: string, detail?: string, duration?: number) => void;
type AttachmentTarget = "certificate" | "regulation" | "annual_review";

type AttachmentInputOptions = {
  setCertificateForm: Dispatch<SetStateAction<CertificateFormState>>;
  setRegulationForm: Dispatch<SetStateAction<RegulationFormState>>;
  setAnnualReviewDraft: Dispatch<SetStateAction<AnnualReviewDraft>>;
  onOpenFile: (filePath: string, fileName?: string | null) => void;
  notify: Notify;
};

export function useAttachmentInput({
  setCertificateForm,
  setRegulationForm,
  setAnnualReviewDraft,
  onOpenFile,
  notify,
}: AttachmentInputOptions) {
  const retryFilesRef = useRef(new Map<string, File>());

  const updateList = useCallback((
    target: AttachmentTarget,
    updater: (items: AttachmentDraftItem[]) => AttachmentDraftItem[],
  ) => {
    if (target === "certificate") {
      setCertificateForm((current) => {
        const next = updater(current.attachments);
        const primary = next.find((item) => item.status === "done" && item.file_path);
        return {
          ...current,
          attachments: next,
          file_path: primary?.file_path ?? null,
          file_name: primary?.file_name ?? null,
        };
      });
      return;
    }
    if (target === "regulation") {
      setRegulationForm((current) => {
        const next = updater(current.attachments);
        const primary = next.find((item) => item.status === "done" && item.file_path);
        return {
          ...current,
          attachments: next,
          file_path: primary?.file_path ?? null,
          file_name: primary?.file_name ?? null,
        };
      });
      return;
    }
    setAnnualReviewDraft((current) => ({
      ...current,
      attachments: updater(current.attachments),
    }));
  }, [setAnnualReviewDraft, setCertificateForm, setRegulationForm]);

  const uploadSingle = useCallback(async (target: AttachmentTarget, uid: string, file: File) => {
    try {
      const uploaded = await api.uploadAttachment(file);
      retryFilesRef.current.delete(uid);
      updateList(target, (items) => items.map((item) => (
        item.uid === uid
          ? {
            ...item,
            file_path: uploaded.file_path,
            file_name: uploaded.file_name || file.name,
            status: "done",
            error: undefined,
            file: undefined,
          }
          : item
      )));
      notify("success", "附件已上传", uploaded.file_name || file.name, 2600);
    } catch (error) {
      const detail = formatApiError(error);
      retryFilesRef.current.set(uid, file);
      updateList(target, (items) => items.map((item) => (
        item.uid === uid
          ? { ...item, status: "error", error: detail, file }
          : item
      )));
      notify("error", `附件上传失败：${file.name}`, detail, 7000);
    }
  }, [notify, updateList]);

  const addFiles = useCallback((target: AttachmentTarget, files: File[]) => {
    if (!files.length) return;
    const drafts = files.map((file) => ({
      uid: createDraftUid(),
      file_path: null,
      file_name: file.name,
      status: "uploading" as const,
      file,
    }));
    updateList(target, (items) => [...items, ...drafts]);
    for (const draft of drafts) {
      void uploadSingle(target, draft.uid, draft.file);
    }
  }, [updateList, uploadSingle]);

  const retryFile = useCallback((target: AttachmentTarget, uid: string) => {
    const file = retryFilesRef.current.get(uid);
    if (!file) {
      notify("warning", "无法重试上传", "请重新选择该附件。");
      return;
    }
    updateList(target, (items) => items.map((item) => (
      item.uid === uid ? { ...item, status: "uploading", error: undefined } : item
    )));
    void uploadSingle(target, uid, file);
  }, [notify, updateList, uploadSingle]);

  const removeFile = useCallback((target: AttachmentTarget, uid: string) => {
    retryFilesRef.current.delete(uid);
    updateList(target, (items) => items.filter((item) => item.uid !== uid));
  }, [updateList]);

  return {
    handleOpenFile: (filePath: string | null, fileName?: string | null) => {
      if (filePath) onOpenFile(filePath, fileName);
    },
    handleAddFilesForCert: (files: File[]) => addFiles("certificate", files),
    handleRetryFileForCert: (uid: string) => retryFile("certificate", uid),
    handleRemoveFileForCert: (uid: string) => removeFile("certificate", uid),
    handleAddFilesForReg: (files: File[]) => addFiles("regulation", files),
    handleRetryFileForReg: (uid: string) => retryFile("regulation", uid),
    handleRemoveFileForReg: (uid: string) => removeFile("regulation", uid),
    handleAddFilesForReview: (files: File[]) => addFiles("annual_review", files),
    handleRetryFileForReview: (uid: string) => retryFile("annual_review", uid),
    handleRemoveFileForReview: (uid: string) => removeFile("annual_review", uid),
  };
}
