import { useState } from "react";
import { Icons } from "../icons";
import type { Certificate, CertificateBundleExportMode } from "../types";
import { normalizeRecordAttachments } from "../utils/attachments";

type Props = {
  certificate: Certificate;
  components: Certificate[];
  busy: boolean;
  onExport: (certificate: Certificate, mode: CertificateBundleExportMode) => void;
};

export function CertificateBundleExport({ certificate, components, busy, onExport }: Props) {
  const [mode, setMode] = useState<CertificateBundleExportMode>("files");
  const registeredFiles = [certificate, ...components].filter((item) => normalizeRecordAttachments(item).length > 0).length;

  return (
    <section className="bundle-export-section" aria-label="整套证书导出" aria-busy={busy}>
      <div className="bundle-export-heading">
        <span className="bundle-export-icon"><Icons.Export /></span>
        <div>
          <h4>整套证书导出</h4>
          <p>整机总证书 1 份 · 关联零部件分项证书 {components.length} 份</p>
        </div>
      </div>
      <fieldset className="bundle-export-options" aria-label="导出内容" disabled={busy}>
        <label className={`bundle-export-option ${mode === "files" ? "is-selected" : ""}`}>
          <input type="radio" name={`bundle-export-mode-${certificate.id}`} value="files" checked={mode === "files"} onChange={() => setMode("files")} />
          <span>
            <strong>证书文件 + 清单</strong>
            <small>ZIP 归档包，含原件和 CSV 清单</small>
          </span>
        </label>
        <label className={`bundle-export-option ${mode === "list" ? "is-selected" : ""}`}>
          <input type="radio" name={`bundle-export-mode-${certificate.id}`} value="list" checked={mode === "list"} onChange={() => setMode("list")} />
          <span>
            <strong>纯清单</strong>
            <small>CSV 表格，含整机和全部关联分项</small>
          </span>
        </label>
      </fieldset>
      <div className="bundle-export-actions">
        <p>
          {mode === "files"
            ? `已登记附件 ${registeredFiles}/${components.length + 1} 份，缺件情况随导出提示。`
            : "保留原附件文件名及登记状态，适合清单核对与提交。"}
        </p>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onExport(certificate, mode)}>
          {busy ? <Icons.Loader /> : <Icons.Export />}
          {busy ? "正在导出…" : mode === "files" ? "导出整套归档包" : "导出纯清单"}
        </button>
      </div>
    </section>
  );
}
