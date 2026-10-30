import type React from "react";
import { Icons } from "../icons";
import { REGULATION_REGIONS } from "../constants";

export type RegulationFormState = {
  title: string;
  region: string;
  category: string;
  description: string;
  file_path: string | null;
  file_name: string | null;
  temp_src_path: string | null;
};

type RegulationFormModalProps = {
  isEditing: boolean;
  form: RegulationFormState;
  categories: string[];
  isDragging: boolean;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
  onFormChange: React.Dispatch<React.SetStateAction<RegulationFormState>>;
  onSelectFile: () => void;
  onDragOver: (event: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (event: React.DragEvent) => void;
};

export function RegulationFormModal({
  isEditing,
  form,
  categories,
  isDragging,
  onSubmit,
  onClose,
  onFormChange,
  onSelectFile,
  onDragOver,
  onDragLeave,
  onDrop,
}: RegulationFormModalProps) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" role="dialog" aria-modal="true" aria-label={isEditing ? "修改法规记录" : "收录新法规"}>
        <form onSubmit={onSubmit}>
          <div className="modal-header">
            <h2>{isEditing ? "修改法规记录" : "收录新法规条文"}</h2>
            <button type="button" className="close-btn" onClick={onClose} aria-label="关闭法规表单" title="关闭">
              <Icons.Close />
            </button>
          </div>
          <div className="modal-body">
            <div className="form-group">
              <label>法规标题 <span style={{ color: "var(--color-danger)" }}>*</span></label>
              <input
                type="text"
                className="form-control"
                placeholder="例如: 欧洲拖拉机两阶段排放法规 (EU) 2016/1628"
                value={form.title}
                onChange={(e) => onFormChange((prev) => ({ ...prev, title: e.target.value }))}
                required
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>适用地区／体系 <span style={{ color: "var(--color-danger)" }}>*</span></label>
                <select
                  className="form-control select-control"
                  value={form.region}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, region: e.target.value }))}
                  required
                >
                  {REGULATION_REGIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>法规分类 <span style={{ color: "var(--color-danger)" }}>*</span></label>
                <select
                  className="form-control select-control"
                  value={form.category}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, category: e.target.value }))}
                  required
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>法规简述 / 摘要要点</label>
              <textarea
                className="form-control"
                rows={4}
                placeholder="简述法规核心条款、实施日期、限制要求（例如：Mar-1 阶段发动机功率范围...）"
                value={form.description}
                onChange={(e) => onFormChange((prev) => ({ ...prev, description: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label>法规文件原文附件 (Tauri 物理拷贝本地存储)</label>
              <div
                className={`file-upload-box ${form.file_name ? "has-file" : ""} ${isDragging ? "dragging" : ""}`}
                onClick={onSelectFile}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
              >
                <div className="upload-icon"><Icons.File /></div>
                <div className="upload-text">
                  {form.file_name ? (
                    <span>已选文件: {form.file_name} (也可拖放新文件至此)</span>
                  ) : (
                    <span>点击或拖放法规 PDF、Word原件到此处进行物理拷贝</span>
                  )}
                </div>
              </div>
              {form.file_name && (
                <span
                  className="file-clear"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFormChange((prev) => ({
                      ...prev,
                      temp_src_path: null,
                      file_name: null,
                      file_path: null,
                    }));
                  }}
                >
                  清除附件
                </span>
              )}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary">保存法规</button>
          </div>
        </form>
      </div>
    </div>
  );
}
