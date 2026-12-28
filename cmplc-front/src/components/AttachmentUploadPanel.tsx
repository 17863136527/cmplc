import { useRef, useState, type DragEvent } from "react";
import { Icons } from "../icons";
import type { AttachmentDraftItem } from "../utils/attachments";

type AttachmentUploadPanelProps = {
  label: string;
  hint: string;
  items: AttachmentDraftItem[];
  disabled?: boolean;
  onAddFiles: (files: File[]) => void;
  onRetryFile: (uid: string) => void;
  onRemoveFile: (uid: string) => void;
  onPreviewFile?: (filePath: string, fileName: string) => void;
};

export function AttachmentUploadPanel({
  label,
  hint,
  items,
  disabled = false,
  onAddFiles,
  onRetryFile,
  onRemoveFile,
  onPreviewFile,
}: AttachmentUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleOpenPicker = () => {
    if (disabled) return;
    inputRef.current?.click();
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onAddFiles(Array.from(fileList));
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    handleFilesSelected(event.dataTransfer.files);
  };

  const uploadingCount = items.filter((item) => item.status === "uploading").length;
  const errorCount = items.filter((item) => item.status === "error").length;

  return (
    <div className="form-group">
      <div className="multi-attachment-label-row">
        <label style={{ marginBottom: 0 }}>{label}</label>
        {items.length > 0 && (
          <span className="multi-attachment-summary">
            共 {items.length} 个附件
            {uploadingCount > 0 ? ` · ${uploadingCount} 个上传中` : ""}
            {errorCount > 0 ? ` · ${errorCount} 个失败` : ""}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        aria-label={`选择${label}`}
        disabled={disabled}
        onChange={(event) => {
          handleFilesSelected(event.target.files);
          event.target.value = "";
        }}
      />

      <div
        className={`file-upload-box multi-attachment-dropzone ${items.length > 0 ? "has-file" : ""} ${isDragging ? "dragging" : ""}`}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={handleOpenPicker}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleOpenPicker();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="upload-icon"><Icons.File /></div>
        <div className="upload-text">
          <span>{hint}</span>
        </div>
      </div>

      {items.length > 0 && (
        <div className="multi-attachment-list" role="list" aria-label={`${label}列表`}>
          {items.map((item) => (
            <div key={item.uid} className={`multi-attachment-row is-${item.status}`} role="listitem">
              <div className="multi-attachment-info">
                <Icons.File />
                {item.status === "done" && item.file_path && onPreviewFile ? (
                  <button
                    type="button"
                    className="multi-attachment-name-btn"
                    title={item.file_name}
                    onClick={() => onPreviewFile(item.file_path!, item.file_name)}
                  >
                    {item.file_name}
                  </button>
                ) : (
                  <span className="multi-attachment-name" title={item.file_name}>{item.file_name}</span>
                )}
              </div>

              <div className="multi-attachment-actions">
                {item.status === "uploading" && (
                  <span className="multi-attachment-status is-uploading">
                    <Icons.Loader /> 上传中…
                  </span>
                )}
                {item.status === "done" && (
                  <span className="multi-attachment-status is-done">已上传</span>
                )}
                {item.status === "error" && (
                  <>
                    <span className="multi-attachment-status is-error" title={item.error}>
                      上传失败{item.error ? `：${item.error}` : ""}
                    </span>
                    {item.file && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm multi-attachment-action-btn"
                        disabled={disabled}
                        onClick={() => onRetryFile(item.uid)}
                      >
                        重试
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="icon-btn icon-btn-danger multi-attachment-remove-btn"
                  disabled={disabled}
                  title="移除附件"
                  aria-label={`移除附件 ${item.file_name}`}
                  onClick={() => onRemoveFile(item.uid)}
                >
                  <Icons.Close />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
