import { useState, type KeyboardEvent } from "react";
import { EMARK_COMPONENT_TYPES } from "../constants";
import { resolveComponentNumberBatch, type NumberBatchResolution, type PendingPlaceholderItem } from "../domain/placeholderLinks";
import { Icons } from "../icons";
import type { Certificate } from "../types";

type EmarkNumberLinkInputProps = {
  allCertificates: Certificate[];
  editingCertificateId?: number | null;
  selectedIds: number[];
  pendingPlaceholders: PendingPlaceholderItem[];
  onApplyBatch: (nextSelectedIds: number[], nextPending: PendingPlaceholderItem[]) => void;
  onUpdatePlaceholderType: (key: string, componentType: string) => void;
  onRemovePlaceholder: (key: string) => void;
  onBindSimilarExisting: (key: string, certificateId: number) => void;
  onClearPlaceholders: () => void;
};

export function EmarkNumberLinkInput({
  allCertificates,
  editingCertificateId,
  selectedIds,
  pendingPlaceholders,
  onApplyBatch,
  onUpdatePlaceholderType,
  onRemovePlaceholder,
  onBindSimilarExisting,
  onClearPlaceholders,
}: EmarkNumberLinkInputProps) {
  const [draftNumbers, setDraftNumbers] = useState("");
  const [lastResult, setLastResult] = useState<NumberBatchResolution | null>(null);

  const handleRecognize = () => {
    if (!draftNumbers.trim()) return;
    const result = resolveComponentNumberBatch({
      rawInput: draftNumbers,
      allCertificates,
      editingCertificateId,
      selectedIds,
      pendingPlaceholders,
    });
    onApplyBatch(result.nextSelectedIds, result.nextPending);
    setLastResult(result);
    setDraftNumbers("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleRecognize();
    }
  };

  const hasFeedback = lastResult && (
    lastResult.matchedExisting.length > 0
    || lastResult.addedPlaceholders.length > 0
    || lastResult.rejectedWhole.length > 0
    || lastResult.alreadySelected.length > 0
    || lastResult.duplicateCount > 0
  );

  return (
    <div className="emark-quick-link-card" aria-label="按编号快速关联零部件证书">
      <div className="emark-quick-link-header">
        <div className="emark-quick-link-title-row">
          <span className="emark-quick-link-icon"><Icons.Plus /></span>
          <div>
            <h4>按零部件编号快速关联 / 自动占位</h4>
            <p>支持输入单个或粘贴多个编号（换行、逗号分隔）：已有证书自动勾选，全新编号保存时自动创建占位。</p>
          </div>
        </div>
        {pendingPlaceholders.length > 0 && (
          <span className="status-badge placeholder">待占位 {pendingPlaceholders.length}</span>
        )}
      </div>

      <div className="emark-quick-input-row">
        <textarea
          className="form-control emark-quick-textarea"
          rows={2}
          aria-label="输入零部件证书编号"
          placeholder={"输入或粘贴零部件证书编号，支持多行或逗号分隔\n例如: e24*76/2014*3301*01, e24*54/2014*9901*00"}
          value={draftNumbers}
          onChange={(event) => setDraftNumbers(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="emark-quick-input-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleRecognize}
            disabled={!draftNumbers.trim()}
          >
            识别并加入
          </button>
          <span className="emark-quick-shortcut">回车识别 · Shift+回车换行</span>
        </div>
      </div>

      {hasFeedback && (
        <div className="emark-link-feedback" role="status" aria-live="polite">
          <div className="emark-link-feedback-items">
            {lastResult.matchedExisting.length > 0 && (
              <span className="feedback-pill success">
                已自动关联 {lastResult.matchedExisting.length} 条已有证书（{lastResult.matchedExisting.map((item) => item.number).join("、")}）
              </span>
            )}
            {lastResult.addedPlaceholders.length > 0 && (
              <span className="feedback-pill placeholder">
                已加入 {lastResult.addedPlaceholders.length} 条待创建占位
              </span>
            )}
            {lastResult.rejectedWhole.length > 0 && (
              <span className="feedback-pill danger">
                已跳过 {lastResult.rejectedWhole.length} 条整机/自身编号（不可关联）：{lastResult.rejectedWhole.map((item) => item.number).join("、")}
              </span>
            )}
            {(lastResult.alreadySelected.length > 0 || lastResult.duplicateCount > 0) && (
              <span className="feedback-pill neutral">
                已忽略 {lastResult.alreadySelected.length + lastResult.duplicateCount} 条已选或重复编号
              </span>
            )}
          </div>
          <button
            type="button"
            className="feedback-dismiss"
            onClick={() => setLastResult(null)}
            aria-label="收起识别结果"
            title="收起"
          >
            <Icons.Close />
          </button>
        </div>
      )}

      {pendingPlaceholders.length > 0 && (
        <div className="placeholder-queue">
          <div className="placeholder-queue-header">
            <span>保存整机时将自动创建以下「欧盟emark / 零部件」占位证书（{pendingPlaceholders.length}）</span>
            <button type="button" className="placeholder-queue-clear" onClick={onClearPlaceholders}>
              清空待占位
            </button>
          </div>
          <div className="placeholder-queue-list">
            {pendingPlaceholders.map((item) => (
              <div
                key={item.key}
                className={`placeholder-queue-item ${item.similarCandidates.length > 0 ? "has-similar" : ""}`}
              >
                <div className="placeholder-queue-main">
                  <div className="placeholder-queue-number-wrap">
                    <code className="placeholder-queue-number">{item.number}</code>
                    <span className="placeholder-mini-tag">自动占位</span>
                  </div>
                  <div className="placeholder-queue-controls">
                    <select
                      className="form-control select-control placeholder-type-select"
                      aria-label={`占位证书 ${item.number} 的零部件类型`}
                      value={item.component_type}
                      onChange={(event) => onUpdatePlaceholderType(item.key, event.target.value)}
                    >
                      <option value="">零部件类型（可选）</option>
                      {EMARK_COMPONENT_TYPES.map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger placeholder-remove-btn"
                      onClick={() => onRemovePlaceholder(item.key)}
                      aria-label={`移除待占位编号 ${item.number}`}
                      title="移除"
                    >
                      <Icons.Close />
                    </button>
                  </div>
                </div>
                {item.similarCandidates.length > 0 && (
                  <div className="placeholder-similar-box">
                    <span className="placeholder-similar-label">
                      <Icons.Alert /> 发现近似已有编号（仅分隔符不同），可直接改绑或保留按新编号占位：
                    </span>
                    <div className="placeholder-similar-actions">
                      {item.similarCandidates.map((candidate) => (
                        <button
                          key={candidate.id}
                          type="button"
                          className="btn btn-secondary btn-sm placeholder-bind-btn"
                          onClick={() => onBindSimilarExisting(item.key, candidate.id!)}
                        >
                          改绑已有：{candidate.number}（{candidate.name}）
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
