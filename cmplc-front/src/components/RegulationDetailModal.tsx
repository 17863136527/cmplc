import { useAuth } from "../auth";
import { Icons } from "../icons";
import type { RecordAttachment, Regulation } from "../types";
import { useDraggableDialog } from "../hooks/useDraggableDialog";
import { normalizeRecordAttachments } from "../utils/attachments";

type RegulationDetailModalProps = {
  regulation: Regulation;
  onClose: () => void;
  onEdit: (regulation: Regulation) => void;
  onOpenFile: (filePath: string | null, fileName?: string | null) => void;
  onSaveAttachment: (attachment?: RecordAttachment) => void;
};

export function RegulationDetailModal({
  regulation,
  onClose,
  onEdit,
  onOpenFile,
  onSaveAttachment,
}: RegulationDetailModalProps) {
  const { dialogProps, handleProps } = useDraggableDialog(regulation.id);
  const { canEdit } = useAuth();
  const attachments = normalizeRecordAttachments(regulation);
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div {...dialogProps} className="modal-content draggable-dialog" role="dialog" aria-modal="true" aria-label="法规详细信息" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header dialog-drag-handle" {...handleProps}>
          <h2>法规详细信息</h2>
          <button className="close-btn" onClick={onClose} aria-label="关闭法规详情" title="关闭"><Icons.Close /></button>
        </div>
        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div>
            <h3 style={{ fontSize: "16px", fontWeight: 700, color: "var(--text-primary)" }}>{regulation.title}</h3>
            <div style={{ display: "flex", gap: "10px", marginTop: "8px" }}>
              <span className="status-badge info">地区／体系: {regulation.region}</span>
              <span className="status-badge success">分类: {regulation.category}</span>
            </div>
          </div>

          <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
            <h4 style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "8px" }}>法规条款及核心摘要</h4>
            <div className="detail-text" style={{ background: "var(--bg-surface-elevated)", padding: "16px", borderRadius: "var(--radius-md)" }}>
              {regulation.description ? regulation.description : <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>暂无简述</span>}
            </div>
          </div>

          {attachments.length > 0 && (
            <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
              <h4 style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "8px" }}>
                原文附件（{attachments.length}）
              </h4>
              <div className="detail-attachment-list">
                {attachments.map((att, index) => (
                  <div key={att.id ?? `${att.file_path}-${index}`} className="detail-attachment-row">
                    <div className="attachment-link" style={{ fontSize: "14px" }} onClick={() => onOpenFile(att.file_path, att.file_name)}>
                      <Icons.File />
                      <span title={att.file_name}>{att.file_name}</span>
                    </div>
                    <div className="detail-attachment-btns">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenFile(att.file_path, att.file_name)}>预览</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSaveAttachment(att)}><Icons.Export /> 另存为</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>关闭</button>
          {canEdit && <button className="btn btn-primary" onClick={() => onEdit(regulation)}>编辑</button>}
        </div>
      </div>
    </div>
  );
}
