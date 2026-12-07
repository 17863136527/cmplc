import { useState, type FormEvent } from "react";
import { Icons } from "../icons";
import { useDraggableDialog } from "../hooks/useDraggableDialog";
import type { PlatformItem, PlatformType } from "../types";
import { getPlatformAliasTarget, PLATFORM_SEPARATOR_RE } from "../utils/platforms";

const PLATFORM_TYPE_OPTIONS: PlatformType[] = ["拖拉机", "收获机", "零部件"];

type PlatformFormModalProps = {
  platforms: PlatformItem[];
  onAddPlatform: (name: string, platformType: PlatformType) => Promise<boolean>;
  onClose: () => void;
};

export function PlatformFormModal({ platforms, onAddPlatform, onClose }: PlatformFormModalProps) {
  const [draftType, setDraftType] = useState<PlatformType>("拖拉机");
  const [draftName, setDraftName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const { dialogProps, handleProps } = useDraggableDialog();

  const validateDraft = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return "请输入平台名称。";
    if (trimmed.length > 64) return "平台名称不能超过 64 个字符。";
    if (PLATFORM_SEPARATOR_RE.test(trimmed)) return "平台名称不能包含顿号或逗号。";
    const aliasTarget = getPlatformAliasTarget(trimmed);
    if (aliasTarget) {
      return `“${trimmed}”已更名为“${aliasTarget}”，请直接使用“${aliasTarget}”。`;
    }
    if (platforms.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) {
      return `平台“${trimmed}”已存在。`;
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const error = validateDraft(draftName);
    if (error) {
      setValidationError(error);
      return;
    }
    setValidationError(null);
    setSubmitting(true);
    try {
      const ok = await onAddPlatform(draftName.trim(), draftType);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div
        {...dialogProps}
        className="modal-content draggable-dialog"
        style={{ ...dialogProps.style, maxWidth: "450px" }}
        role="dialog"
        aria-modal="true"
        aria-label="新增产品平台"
      >
        <form onSubmit={handleSubmit}>
          <div className="modal-header dialog-drag-handle" {...handleProps}>
            <h2>新增产品平台</h2>
            <button type="button" className="close-btn" onClick={onClose} aria-label="关闭新增平台表单" title="关闭">
              <Icons.Close />
            </button>
          </div>
          <div className="modal-body">
            <div className="form-group">
              <label>平台类型 <span style={{ color: "var(--color-danger)" }}>*</span></label>
              <select
                className="form-control"
                aria-label="平台类型"
                value={draftType}
                onChange={(event) => setDraftType(event.target.value as PlatformType)}
              >
                {PLATFORM_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>平台名称 <span style={{ color: "var(--color-danger)" }}>*</span></label>
              <input
                type="text"
                className={`form-control ${validationError ? "is-invalid" : ""}`}
                value={draftName}
                maxLength={64}
                placeholder="输入新平台名称，例如 M9000、E9000..."
                aria-label="新增平台名称"
                disabled={submitting}
                onChange={(event) => {
                  setDraftName(event.target.value);
                  if (validationError) setValidationError(null);
                }}
              />
              {validationError && (
                <div className="platform-add-error" role="alert">
                  {validationError}
                </div>
              )}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary" disabled={submitting || !draftName.trim()}>
              {submitting ? "添加中..." : "确认添加"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
