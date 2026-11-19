import type React from "react";
import { Icons } from "../icons";
import { useDraggableDialog } from "../hooks/useDraggableDialog";

export type CertificateTypeFormState = {
  name: string;
  default_validity_months: string;
  is_perpetual: boolean;
  reminder_days: string;
  annual_review_enabled: boolean;
  annual_review_interval_months: string;
  annual_review_reminder_days: string;
};

type CertificateTypeModalProps = {
  isEditing: boolean;
  form: CertificateTypeFormState;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
  onFormChange: React.Dispatch<React.SetStateAction<CertificateTypeFormState>>;
};

export function CertificateTypeModal({
  isEditing,
  form,
  onSubmit,
  onClose,
  onFormChange,
}: CertificateTypeModalProps) {
  const { dialogProps, handleProps } = useDraggableDialog();
  return (
    <div className="modal-overlay">
      <div {...dialogProps} className="modal-content draggable-dialog" style={{ ...dialogProps.style, maxWidth: "450px" }} role="dialog" aria-modal="true" aria-label={isEditing ? "修改证书类型" : "新增证书类型"}>
        <form onSubmit={onSubmit}>
          <div className="modal-header dialog-drag-handle" {...handleProps}>
            <h2>{isEditing ? "修改证书类型" : "新增证书类型"}</h2>
            <button type="button" className="close-btn" onClick={onClose} aria-label="关闭证书类型表单" title="关闭">
              <Icons.Close />
            </button>
          </div>
          <div className="modal-body">
            <div className="form-group">
              <label>证书类型名称 <span style={{ color: "var(--color-danger)" }}>*</span></label>
              <input
                type="text"
                className="form-control"
                placeholder="例如: 巴西 MAR-1 发动机认证"
                value={form.name}
                onChange={(e) => onFormChange((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <label style={{ marginBottom: 0 }}>默认有效期时长</label>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={form.is_perpetual}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onFormChange((prev) => ({
                        ...prev,
                        is_perpetual: checked,
                        default_validity_months: checked ? "" : "60",
                      }));
                    }}
                  />
                  <span>长期有效 (无固定限期)</span>
                </label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="number"
                  className="form-control"
                  value={form.default_validity_months}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, default_validity_months: e.target.value }))}
                  disabled={form.is_perpetual}
                  required={!form.is_perpetual}
                  min="1"
                />
                <span style={{ fontSize: "13.5px", color: "var(--text-secondary)" }}>个月</span>
              </div>
            </div>

            <div className="form-group">
              <label>临期提前预警天数 <span style={{ color: "var(--color-danger)" }}>*</span></label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="number"
                  className="form-control"
                  value={form.reminder_days}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, reminder_days: e.target.value }))}
                  required
                  min="1"
                />
                <span style={{ fontSize: "13.5px", color: "var(--text-secondary)" }}>天</span>
              </div>
            </div>

            <div className="form-group annual-review-section annual-review-type-section">
              <div className="annual-review-heading annual-review-type-heading">
                <div>
                  <label>默认年审</label>
                  <small className="annual-review-caption">类型预设</small>
                </div>
                <label className="annual-review-switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={form.annual_review_enabled}
                    onChange={(event) => onFormChange((current) => ({
                      ...current,
                      annual_review_enabled: event.target.checked,
                    }))}
                  />
                  <span className="annual-review-switch-track" aria-hidden="true" />
                  <span>{form.annual_review_enabled ? "已启用" : "仅保留预设"}</span>
                </label>
              </div>
              <div className="annual-review-type-fields">
                <div className="form-group">
                  <label>年审周期（月）</label>
                  <input
                    type="number"
                    className="form-control"
                    value={form.annual_review_interval_months}
                    onChange={(event) => onFormChange((current) => ({ ...current, annual_review_interval_months: event.target.value }))}
                    min="1"
                    max="120"
                    required
                  />
                </div>
                <div className="form-group">
                  <label>提前提醒（天）</label>
                  <input
                    type="number"
                    className="form-control"
                    value={form.annual_review_reminder_days}
                    onChange={(event) => onFormChange((current) => ({ ...current, annual_review_reminder_days: event.target.value }))}
                    min="0"
                    max="365"
                    required
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary">保存类型</button>
          </div>
        </form>
      </div>
    </div>
  );
}
