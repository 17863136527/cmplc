import { useRef, useState, type FormEvent } from "react";
import { api } from "../api";
import type { AnnualReviewStatus } from "../domain/annualReview";
import type { AnnualReviewRecord, Certificate } from "../types";
import type { ConfirmDialogState } from "../components/ConfirmDialog";
import type { ToastKind } from "../components/ToastViewport";
import { formatLocalDate } from "../utils/date";
import {
  formatApiError,
  hasBlockingAttachments,
  toAttachmentDrafts,
  toSavedAttachments,
  type AttachmentDraftItem,
} from "../utils/attachments";

export type AnnualReviewDraft = {
  scheduled_due_date: string;
  completed_date: string;
  notes: string;
  attachments: AttachmentDraftItem[];
};

type Options = {
  fetchData: () => Promise<void>;
  notify: (kind: ToastKind, title: string, detail?: string) => void;
  setConfirmDialog: (state: ConfirmDialogState | null) => void;
  setConfirmBusy: (busy: boolean) => void;
};

const localToday = () => formatLocalDate(new Date());

export function useAnnualReviewWorkflows({ fetchData, notify, setConfirmDialog, setConfirmBusy }: Options) {
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [editingRecord, setEditingRecord] = useState<AnnualReviewRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [draft, setDraft] = useState<AnnualReviewDraft>({
    scheduled_due_date: "",
    completed_date: "",
    notes: "",
    attachments: [],
  });

  const close = () => {
    setCertificate(null);
    setEditingRecord(null);
  };

  const openNew = (target: Certificate, status: AnnualReviewStatus) => {
    setCertificate(target);
    setEditingRecord(null);
    setDraft({
      scheduled_due_date: status.nextDueDate || "",
      completed_date: localToday(),
      notes: "",
      attachments: [],
    });
  };

  const openEdit = (target: Certificate, record: AnnualReviewRecord) => {
    setCertificate(target);
    setEditingRecord(record);
    setDraft({
      scheduled_due_date: record.scheduled_due_date,
      completed_date: record.completed_date,
      notes: record.notes || "",
      attachments: toAttachmentDrafts(record),
    });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!certificate?.id || saveLock.current) return;
    if (hasBlockingAttachments(draft.attachments)) {
      notify("warning", "请等待附件上传完成", "存在正在上传或上传失败的附件，请处理后再保存。");
      return;
    }
    saveLock.current = true;
    setSaving(true);
    try {
      const record: AnnualReviewRecord = {
        id: editingRecord?.id,
        certificate_id: certificate.id,
        scheduled_due_date: draft.scheduled_due_date,
        completed_date: draft.completed_date,
        notes: draft.notes.trim() || null,
        attachments: toSavedAttachments(draft.attachments),
      };
      if (editingRecord) await api.updateAnnualReviewRecord(record);
      else await api.addAnnualReviewRecord(record);
      await fetchData();
      notify("success", editingRecord ? "年审记录已更新" : "年审完成已登记");
      close();
    } catch (error) {
      notify("error", "年审记录保存失败", formatApiError(error));
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const requestDelete = (target: Certificate, record: AnnualReviewRecord) => {
    if (!record.id) return;
    setConfirmDialog({
      title: "删除年审记录",
      description: `将删除 ${target.name} 在 ${record.scheduled_due_date} 的年审记录。删除后下次年审日期会重新计算。`,
      confirmLabel: "删除记录",
      tone: "danger",
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await api.deleteAnnualReviewRecord(record.id as number);
          await fetchData();
          notify("success", "年审记录已删除");
          setConfirmDialog(null);
        } catch (error) {
          notify("error", "年审记录删除失败", formatApiError(error));
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  return { certificate, editingRecord, saving, draft, setDraft, openNew, openEdit, close, save, requestDelete };
}
