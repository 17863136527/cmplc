import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { Icons } from "../icons";

type FilePreviewModalProps = {
  filePath: string;
  fileName: string | null;
  onClose: () => void;
};

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; url: string; mime: string }
  | { status: "unsupported"; message: string }
  | { status: "error"; message: string };

export function FilePreviewModal({ filePath, fileName, onClose }: FilePreviewModalProps) {
  const [state, setState] = useState<PreviewState>({ status: "loading" });
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const openedExternally = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    openedExternally.current = false;
    setState({ status: "loading" });
    api.previewAttachment(filePath)
      .then((result) => {
        if (cancelled) {
          URL.revokeObjectURL(result.url);
          return;
        }
        objectUrl = result.url;
        setState({ status: "ready", url: result.url, mime: result.mime });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 415) {
          setState({ status: "unsupported", message: error.message });
        } else {
          setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
        }
      });
    return () => {
      cancelled = true;
      // 已在新窗口打开时保留 objectURL，否则新标签页里的 PDF 会变成空白页
      if (objectUrl && !openedExternally.current) URL.revokeObjectURL(objectUrl);
    };
  }, [filePath]);

  const handleOpenInNewWindow = () => {
    if (state.status !== "ready") return;
    openedExternally.current = true;
    window.open(state.url, "_blank");
  };

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      await api.downloadAttachmentByPath(filePath, fileName);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : String(error));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content file-preview-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="在线预览"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 title={fileName || undefined}>{fileName || "在线预览"}</h2>
          <button className="close-btn" onClick={onClose} aria-label="关闭预览" title="关闭"><Icons.Close /></button>
        </div>
        <div className="modal-body file-preview-body">
          {state.status === "loading" && (
            <div className="loading-indicator"><Icons.Loader /> 正在加载预览...</div>
          )}
          {state.status === "ready" && state.mime === "application/pdf" && (
            <iframe className="file-preview-frame" src={state.url} title="文件预览" />
          )}
          {state.status === "ready" && state.mime.startsWith("image/") && (
            <img className="file-preview-image" src={state.url} alt={fileName || "证书扫描件"} />
          )}
          {state.status === "unsupported" && (
            <div className="empty-state"><p>{state.message}</p></div>
          )}
          {state.status === "error" && (
            <div className="empty-state" role="alert"><p>预览失败：{state.message}</p></div>
          )}
        </div>
        <div className="modal-footer">
          {downloadError && <span role="alert" style={{ color: "var(--danger, #c0392b)", fontSize: "13px" }}>下载失败：{downloadError}</span>}
          <button className="btn btn-secondary" onClick={onClose}>关闭</button>
          {state.status === "ready" && state.mime === "application/pdf" && (
            <button className="btn btn-secondary" onClick={handleOpenInNewWindow}>在新窗口打开</button>
          )}
          <button className="btn btn-primary" onClick={() => void handleDownload()} disabled={downloading}>
            <Icons.Export /> 下载原件
          </button>
        </div>
      </div>
    </div>
  );
}