import type React from "react";
import { Icons } from "../icons";
import type { Certificate } from "../types";
import type { AnnualReviewDraft } from "../hooks/useAnnualReviewWorkflows";
import { useDraggableDialog } from "../hooks/useDraggableDialog";
import { AttachmentUploadPanel } from "./AttachmentUploadPanel";
import { hasBlockingAttachments } from "../utils/attachments";

type Props = {
  saving?: boolean;
  certificate: Certificate;
  isEditing: boolean;
  draft: AnnualReviewDraft;
  onDraftChange: React.Dispatch<React.SetStateAction<AnnualReviewDraft>>;
  onAddFiles: (files: File[]) => void;
  onRetryFile: (uid: string) => void;
  onRemoveFile: (uid: string) => void;
  onPreviewFile?: (filePath: string, fileName: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
};

export function AnnualReviewModal({
  saving = false,
  certificate,
  isEditing,
  draft,
  onDraftChange,
  onAddFiles,
  onRetryFile,
  onRemoveFile,
  onPreviewFile,
  onSubmit,
  onClose,
}: Props) {
  const { dialogProps, handleProps } = useDraggableDialog();
  const hasBlocking = hasBlockingAttachments(draft.attachments ?? []);
  return (
    <div className="modal-overlay" onMouseDown={() => !saving && onClose()}>
      <div {...dialogProps} className="modal-content annual-review-modal draggable-dialog" role="dialog" aria-modal="true" aria-label={isEditing ? "编辑年审记录" : "登记年审完成"} onMouseDown={(event) => event.stopPropagation()}>
        <form onSubmit={onSubmit}>
          <div className="modal-header dialog-drag-handle" {...handleProps}>
            <div>
              <h2>{isEditing ? "编辑年审记录" : "登记年审完成"}</h2>
              <p className="modal-subtitle">{certificate.name} · {certificate.number}</p>
            </div>
            <button type="button" className="close-btn" onClick={onClose} disabled={saving} aria-label="关闭年审表单" title="关闭"><Icons.Close /></button>
          </div>
          <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, pointerEvents: saving ? "none" : undefined }}>
          <div className="modal-body">
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="annual-review-due">本周期应审日期</label>
                <input id="annual-review-due" type="date" className="form-control" value={draft.scheduled_due_date} onChange={(event) => onDraftChange((current) => ({ ...current, scheduled_due_date: event.target.value }))} required />
              </div>
              <div className="form-group">
                <label htmlFor="annual-review-completed">实际完成日期</label>
                <input id="annual-review-completed" type="date" className="form-control" value={draft.completed_date} onChange={(event) => onDraftChange((current) => ({ ...current, completed_date: event.target.value }))} required />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="annual-review-notes">年审备注</label>
              <textarea id="annual-review-notes" className="form-control" rows={3} placeholder="记录审核机构、审核结论或整改事项..." value={draft.notes} onChange={(event) => onDraftChange((current) => ({ ...current, notes: event.target.value }))} />
            </div>
            <AttachmentUploadPanel
              label="年审证明附件"
              hint="点击或拖放添加文件（支持一次选择多个 PDF、图片等附件）"
              items={draft.attachments ?? []}
              disabled={saving}
              onAddFiles={onAddFiles}
              onRetryFile={onRetryFile}
              onRemoveFile={onRemoveFile}
              onPreviewFile={onPreviewFile}
            />
          </div>
          </fieldset>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>取消</button>
            <button type="submit" className="btn btn-primary" disabled={saving || hasBlocking}>
              {saving ? "正在保存…" : isEditing ? "保存修改" : "登记完成"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
