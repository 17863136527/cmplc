import { useState, type FormEvent } from "react";
import { Icons } from "../icons";
import type { PlatformItem } from "../types";
import { getPlatformAliasTarget, PLATFORM_SEPARATOR_RE } from "../utils/platforms";

type PlatformSettingsSectionProps = {
  platforms: PlatformItem[];
  canEdit: boolean;
  onAddPlatform: (name: string) => Promise<boolean>;
  onDeletePlatform: (platform: PlatformItem) => void;
};

export function PlatformSettingsSection({
  platforms,
  canEdit,
  onAddPlatform,
  onDeletePlatform,
}: PlatformSettingsSectionProps) {
  const [draftName, setDraftName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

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
      const ok = await onAddPlatform(draftName.trim());
      if (ok) setDraftName("");
    } finally {
      setSubmitting(false);
    }
  };

  const protectedCount = platforms.filter((item) => item.certificate_count > 0).length;

  return (
    <div className="settings-section">
      <div className="settings-section-title">
        <div className="platform-section-heading">
          <span>产品平台维护</span>
          <span className="platform-count-pill">共 {platforms.length} 个</span>
          {protectedCount > 0 && (
            <span className="platform-count-pill platform-count-pill--protected">
              {protectedCount} 个已关联证书
            </span>
          )}
        </div>
      </div>
      <p className="settings-description">
        维护证书录入与筛选时的可选产品平台。若平台下存在已关联证书，将自动锁定保护，禁止删除。
      </p>

      {canEdit && (
        <form className="platform-add-bar" onSubmit={handleSubmit} noValidate>
          <div className="platform-add-input-wrap">
            <input
              type="text"
              className={`form-control platform-add-input ${validationError ? "is-invalid" : ""}`}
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
            <button
              type="submit"
              className="btn btn-primary btn-sm platform-add-submit"
              disabled={submitting || !draftName.trim()}
            >
              <Icons.Plus /> {submitting ? "添加中..." : "添加平台"}
            </button>
          </div>
          {validationError && (
            <div className="platform-add-error" role="alert">
              {validationError}
            </div>
          )}
        </form>
      )}

      {platforms.length === 0 ? (
        <div className="platform-empty-state">暂无可选平台，请先在上方添加产品平台。</div>
      ) : (
        <div className="platform-manage-grid" role="list" aria-label="产品平台列表">
          {platforms.map((platform) => {
            const isUsed = platform.certificate_count > 0;
            return (
              <div
                key={platform.id}
                role="listitem"
                className={`platform-manage-card ${isUsed ? "is-protected" : ""}`}
              >
                <div className="platform-manage-meta">
                  <span className="platform-manage-name" title={platform.name}>
                    {platform.name}
                  </span>
                  <span className={`platform-usage-badge ${isUsed ? "is-used" : "is-idle"}`}>
                    {isUsed ? `${platform.certificate_count} 张证书` : "未使用"}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    className={`platform-delete-btn ${isUsed ? "is-locked" : ""}`}
                    disabled={isUsed}
                    aria-label={isUsed ? `平台 ${platform.name} 已关联 ${platform.certificate_count} 张证书，禁止删除` : `删除平台 ${platform.name}`}
                    title={isUsed ? `该平台下仍有 ${platform.certificate_count} 张证书，禁止删除` : `删除平台 ${platform.name}`}
                    onClick={() => onDeletePlatform(platform)}
                  >
                    {isUsed ? <Icons.Lock /> : <Icons.Trash />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
