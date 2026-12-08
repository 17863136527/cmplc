import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { EMARK_COMPONENT_TYPES } from "../constants";
import { isWholeCertificate } from "../domain/certificates";
import {
  extractCertificateEntriesFromText,
  isMultiEntryOrTableInput,
  matchSubordinateCertificates,
  normalizeCertificateNumber,
} from "../domain/emarkNumberMatch";
import { resolveComponentNumberBatch, type NumberBatchResolution, type PendingPlaceholderItem } from "../domain/placeholderLinks";
import { Icons } from "../icons";
import type { Certificate } from "../types";
import { certificateHasPlatform } from "../utils/platforms";

type EmarkNumberLinkInputProps = {
  allCertificates: Certificate[];
  editingCertificateId?: number | null;
  selectedIds: number[];
  pendingPlaceholders: PendingPlaceholderItem[];
  componentPlatforms?: readonly string[];
  onApplyBatch: (nextSelectedIds: number[], nextPending: PendingPlaceholderItem[]) => void;
  onUnlinkSelected: (certificateId: number) => void;
  onClearSelected?: () => void;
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
  componentPlatforms = [],
  onApplyBatch,
  onUnlinkSelected,
  onClearSelected,
  onUpdatePlaceholderType,
  onRemovePlaceholder,
  onBindSimilarExisting,
  onClearPlaceholders,
}: EmarkNumberLinkInputProps) {
  const [draftNumbers, setDraftNumbers] = useState("");
  const [matchPlatform, setMatchPlatform] = useState("");
  const [lastResult, setLastResult] = useState<NumberBatchResolution | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const trimmedDraft = draftNumbers.trim();
  const isBatchMode = useMemo(() => isMultiEntryOrTableInput(draftNumbers), [draftNumbers]);

  // 选中零部件平台后，实时候选与批量识别仅在该平台下的证书中匹配
  const matchingPool = useMemo(
    () => (matchPlatform ? allCertificates.filter((cert) => certificateHasPlatform(cert.platform, matchPlatform)) : allCertificates),
    [allCertificates, matchPlatform],
  );

  const extractedPreview = useMemo(
    () => (isBatchMode ? extractCertificateEntriesFromText(draftNumbers) : []),
    [draftNumbers, isBatchMode],
  );

  const suggestions = useMemo(
    () => (trimmedDraft && !isBatchMode
      ? matchSubordinateCertificates(trimmedDraft, matchingPool, editingCertificateId, 8)
      : []),
    [matchingPool, editingCertificateId, isBatchMode, trimmedDraft],
  );

  const matchedWholeSingle = useMemo(() => {
    if (!trimmedDraft || isBatchMode) return null;
    const normalized = normalizeCertificateNumber(trimmedDraft);
    if (!normalized) return null;
    return matchingPool.find(
      (cert) => normalizeCertificateNumber(cert.number) === normalized
        && (cert.id === editingCertificateId || isWholeCertificate(cert)),
    ) ?? null;
  }, [matchingPool, editingCertificateId, isBatchMode, trimmedDraft]);

  const hasExactSubordinateMatch = useMemo(
    () => suggestions.some((item) => item.matchKind === "exact"),
    [suggestions],
  );

  const selectedCertificates = useMemo(() => {
    const byId = new Map<number, Certificate>();
    for (const cert of allCertificates) {
      if (typeof cert.id === "number") byId.set(cert.id, cert);
    }
    return selectedIds
      .map((id) => byId.get(id))
      .filter((item): item is Certificate => Boolean(item));
  }, [allCertificates, selectedIds]);

  const showDropdown = isDropdownOpen && Boolean(trimmedDraft) && !isBatchMode;

  useEffect(() => {
    setActiveIndex(-1);
  }, [draftNumbers]);

  useEffect(() => {
    if (!showDropdown) return;
    dropdownRef.current?.scrollIntoView?.({ block: "nearest" });
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && containerRef.current?.contains(event.target)) return;
      setIsDropdownOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [showDropdown]);

  const handleRecognize = () => {
    if (!trimmedDraft) return;
    const result = resolveComponentNumberBatch({
      rawInput: draftNumbers,
      allCertificates: matchingPool,
      editingCertificateId,
      selectedIds,
      pendingPlaceholders,
    });
    onApplyBatch(result.nextSelectedIds, result.nextPending);
    setLastResult(result);
    setDraftNumbers("");
    setIsDropdownOpen(false);
    setActiveIndex(-1);
  };

  const handlePickSuggestion = (certificate: Certificate) => {
    if (typeof certificate.id !== "number") return;
    const already = selectedIds.includes(certificate.id);
    if (!already) {
      onApplyBatch([...selectedIds, certificate.id], pendingPlaceholders);
      setLastResult({
        nextSelectedIds: [...selectedIds, certificate.id],
        nextPending: pendingPlaceholders,
        matchedExisting: [certificate],
        alreadySelected: [],
        addedPlaceholders: [],
        rejectedWhole: [],
        ambiguousMatches: [],
        duplicateCount: 0,
      });
    }
    setDraftNumbers("");
    setIsDropdownOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (showDropdown && suggestions.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
        return;
      }
    }
    if (event.key === "Escape" && showDropdown) {
      event.preventDefault();
      event.stopPropagation();
      setIsDropdownOpen(false);
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (showDropdown && activeIndex >= 0 && suggestions[activeIndex]) {
        handlePickSuggestion(suggestions[activeIndex].certificate);
        return;
      }
      handleRecognize();
    }
  };

  const hasFeedback = lastResult && (
    lastResult.matchedExisting.length > 0
    || lastResult.addedPlaceholders.length > 0
    || lastResult.rejectedWhole.length > 0
    || lastResult.ambiguousMatches.length > 0
    || lastResult.alreadySelected.length > 0
    || lastResult.duplicateCount > 0
  );

  const componentMetaText = (cert: Certificate) => {
    const parts: string[] = [];
    if (cert.component_type) {
      parts.push(cert.component_detail ? `${cert.component_type} (${cert.component_detail})` : cert.component_type);
    }
    parts.push(`平台: ${cert.platform || "未分类"}`);
    if (cert.manufacturer) parts.push(`厂家: ${cert.manufacturer}`);
    return parts.join(" · ");
  };

  return (
    <div className="emark-quick-link-card" ref={containerRef} aria-label="关联零部件证书">
      <div className="emark-quick-link-header">
        <div className="emark-quick-link-title-row">
          <span className="emark-quick-link-icon"><Icons.Plus /></span>
          <div>
            <h4>关联零部件证书</h4>
            <p>输入编号或名称实时匹配（支持大E/小e版本号模糊识别），或直接粘贴整机零部件列表批量关联与自动占位。</p>
          </div>
        </div>
        <div className="emark-header-counters">
          <span className="status-badge success">已关联 {selectedCertificates.length}</span>
          {pendingPlaceholders.length > 0 && (
            <span className="status-badge placeholder">待占位 {pendingPlaceholders.length}</span>
          )}
        </div>
      </div>

      <div className="emark-input-anchor">
        <div className="emark-quick-input-row">
          <textarea
            ref={inputRef}
            className="form-control emark-quick-textarea"
            rows={2}
            aria-label="输入零部件证书编号"
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            placeholder={"输入编号/名称搜索（如 e24*76/2014*3301*02、E4*43R01、前照灯），或直接粘贴整机零部件表格多行内容"}
            value={draftNumbers}
            onFocus={() => setIsDropdownOpen(true)}
            onChange={(event) => {
              setDraftNumbers(event.target.value);
              setIsDropdownOpen(true);
            }}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div className="emark-quick-input-actions">
          <span className="emark-quick-shortcut">回车确认 · ↑↓选候选</span>
          {componentPlatforms.length > 0 && (
            <select
              className="form-control select-control emark-platform-filter"
              aria-label="限定识别平台"
              title="限定识别匹配范围：只匹配所选零部件平台下的证书"
              value={matchPlatform}
              onChange={(event) => setMatchPlatform(event.target.value)}
            >
              <option value="">全部零部件平台</option>
              {componentPlatforms.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleRecognize}
            disabled={!trimmedDraft}
          >
            识别并加入
          </button>
        </div>

        {showDropdown && (
          <div ref={dropdownRef} className="emark-suggest-dropdown" role="listbox" aria-label="匹配证书候选">
            <div className="emark-suggest-header">
              <span>
                {suggestions.length > 0
                  ? `匹配到 ${suggestions.length} 条库内零部件证书（支持大E/小e版本号模糊匹配）`
                  : "未在库内找到匹配的零部件证书"}
              </span>
              <button
                type="button"
                className="feedback-dismiss"
                onClick={() => setIsDropdownOpen(false)}
                aria-label="关闭候选下拉"
              >
                <Icons.Close />
              </button>
            </div>

            {suggestions.length > 0 && (
              <div className="emark-suggest-list">
                {suggestions.map((match, index) => {
                  const cert = match.certificate;
                  const alreadyLinked = typeof cert.id === "number" && selectedIds.includes(cert.id);
                  return (
                    <button
                      key={cert.id}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      className={`emark-suggest-item ${index === activeIndex ? "is-active" : ""} ${alreadyLinked ? "is-linked" : ""}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handlePickSuggestion(cert)}
                    >
                      <div className="emark-suggest-top">
                        <span className="emark-suggest-name">
                          <span>{cert.name}</span>
                          {cert.is_placeholder && <span className="placeholder-mini-tag">待补充</span>}
                        </span>
                        <span className="emark-suggest-badges">
                          <span className={`match-reason-pill is-${match.matchKind}`}>{match.reasonLabel}</span>
                          {alreadyLinked && <span className="match-reason-pill is-linked">已关联</span>}
                        </span>
                      </div>
                      <div className="emark-suggest-number">{cert.number}</div>
                      <div className="emark-suggest-meta">{componentMetaText(cert)}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {matchedWholeSingle ? (
              <div className="emark-suggest-warning">
                <Icons.Alert /> 「{matchedWholeSingle.number}」（{matchedWholeSingle.name}）为整机证书，不可作为下属零部件关联。
              </div>
            ) : !hasExactSubordinateMatch && (
              <button
                type="button"
                className="emark-suggest-create-btn"
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleRecognize}
              >
                <Icons.Plus />
                <span>库内无精确匹配，将「<code>{trimmedDraft}</code>」加入待创建占位清单</span>
              </button>
            )}
          </div>
        )}
      </div>

      {isBatchMode && (
        <div className="emark-batch-preview" role="status">
          {extractedPreview.length > 0 ? (
            <>
              <span className="emark-batch-preview-count">
                已从粘贴内容识别出 <strong>{extractedPreview.length}</strong> 个证书编号：
              </span>
              <span className="emark-batch-preview-codes">
                {extractedPreview.slice(0, 3).map((item) => item.number).join("、")}
                {extractedPreview.length > 3 ? ` 等 ${extractedPreview.length} 条` : ""}
              </span>
            </>
          ) : (
            <span className="emark-batch-preview-empty">未从当前粘贴文本中识别出有效证书编号，请检查内容格式。</span>
          )}
        </div>
      )}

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
            {lastResult.ambiguousMatches.length > 0 && (
              <span className="feedback-pill danger">
                {lastResult.ambiguousMatches.length} 条编号存在多条历史重号，请在输入框下拉手动选择：{lastResult.ambiguousMatches.map((item) => item.number).join("、")}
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

      {selectedCertificates.length > 0 ? (
        <div className="emark-linked-section">
          <div className="placeholder-queue-header">
            <span>已关联零部件证书（{selectedCertificates.length}）</span>
            {onClearSelected && selectedCertificates.length > 1 && (
              <button type="button" className="placeholder-queue-clear" onClick={onClearSelected}>
                清空已关联
              </button>
            )}
          </div>
          <div className="emark-linked-list">
            {selectedCertificates.map((cert) => (
              <div key={cert.id} className="emark-linked-item">
                <div className="emark-linked-main">
                  <div className="emark-linked-title">
                    <span>{cert.name}</span>
                    {cert.is_placeholder && <span className="placeholder-mini-tag">待补充</span>}
                  </div>
                  <div className="emark-linked-meta">{componentMetaText(cert)}</div>
                </div>
                <div className="emark-linked-right">
                  <code className="emark-linked-number">{cert.number}</code>
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger placeholder-remove-btn"
                    onClick={() => onUnlinkSelected(cert.id!)}
                    aria-label={`取消关联证书 ${cert.name}`}
                    title="取消关联"
                  >
                    <Icons.Close />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : pendingPlaceholders.length === 0 && (
        <div className="emark-linked-empty">
          暂未关联零部件证书。可在上方输入编号/名称实时检索，或直接从整机证书复制零部件清单粘贴至此。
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
                      <Icons.Alert /> 发现版本相近或格式近似的已有证书，可直接改绑或保留按新编号占位：
                    </span>
                    <div className="placeholder-similar-actions">
                      {item.similarCandidates.map((match) => (
                        <button
                          key={match.certificate.id}
                          type="button"
                          className="btn btn-secondary btn-sm placeholder-bind-btn"
                          onClick={() => onBindSimilarExisting(item.key, match.certificate.id!)}
                        >
                          <span>改绑已有：{match.certificate.number}（{match.certificate.name}）</span>
                          <span className={`match-reason-pill is-${match.matchKind}`}>{match.reasonLabel}</span>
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
