import type React from "react";
import { Icons } from "../icons";
import type { Certificate } from "../types";
import type { AnnualReviewDraft } from "../hooks/useAnnualReviewWorkflows";
import { useDraggableDialog } from "../hooks/useDraggableDialog";

type Props = {
  certificate: Certificate;
  isEditing: boolean;
  draft: AnnualReviewDraft;
  onDraftChange: React.Dispatch<React.SetStateAction<AnnualReviewDraft>>;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
};

export function AnnualReviewModal({ certificate, isEditing, draft, onDraftChange, onSubmit, onClose }: Props) {
  const { dialogProps, handleProps } = useDraggableDialog();
  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div {...dialogProps} className="modal-content annual-review-modal draggable-dialog" role="dialog" aria-modal="true" aria-label={isEditing ? "编辑年审记录" : "登记年审完成"} onMouseDown={(event) => event.stopPropagation()}>
        <form onSubmit={onSubmit}>
          <div className="modal-header dialog-drag-handle" {...handleProps}>
            <div>
              <h2>{isEditing ? "编辑年审记录" : "登记年审完成"}</h2>
              <p className="modal-subtitle">{certificate.name} · {certificate.number}</p>
            </div>
            <button type="button" className="close-btn" onClick={onClose} aria-label="关闭年审表单" title="关闭"><Icons.Close /></button>
          </div>
          <div className="modal-body">
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="annual-review-due">本周期应审日期</label>
                <input id="annual-review-due" type="date" className="form-control" required value={draft.scheduled_due_date} onChange={(event) => onDraftChange((current) => ({ ...current, scheduled_due_date: event.target.value }))} />
              </div>
              <div className="form-group">
                <label htmlFor="annual-review-completed">实际完成日期</label>
                <input id="annual-review-completed" type="date" className="form-control" required value={draft.completed_date} onChange={(event) => onDraftChange((current) => ({ ...current, completed_date: event.target.value }))} />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="annual-review-notes">备注</label>
              <textarea id="annual-review-notes" className="form-control" rows={4} placeholder="可填写年审机构、结果或凭证位置" value={draft.notes} onChange={(event) => onDraftChange((current) => ({ ...current, notes: event.target.value }))} />
            </div>
            <p className="form-hint">下次年审按“本周期应审日期 + 周期”计算，实际完成日期不会改变固定周年节奏。</p>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary">{isEditing ? "保存修改" : "确认完成"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
