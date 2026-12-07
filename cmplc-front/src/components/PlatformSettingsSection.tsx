import { useState } from "react";
import { Icons } from "../icons";
import type { PlatformItem, PlatformType } from "../types";
import { PlatformFormModal } from "./PlatformFormModal";

const PLATFORM_TYPE_TAG_CLASS: Record<PlatformType, string> = {
  拖拉机: "platform-type-tag--tractor",
  收获机: "platform-type-tag--harvester",
  零部件: "platform-type-tag--component",
};

type PlatformSettingsSectionProps = {
  platforms: PlatformItem[];
  canEdit: boolean;
  onAddPlatform: (name: string, platformType: PlatformType) => Promise<boolean>;
  onDeletePlatform: (platform: PlatformItem) => void;
};

export function PlatformSettingsSection({
  platforms,
  canEdit,
  onAddPlatform,
  onDeletePlatform,
}: PlatformSettingsSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);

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
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary btn-sm platform-add-btn"
              onClick={() => setModalOpen(true)}
            >
              <Icons.Plus /> 添加平台
            </button>
          )}
        </div>
      </div>
      <p className="settings-description">
        维护证书录入与筛选时的可选产品平台。若平台下存在已关联证书，将自动锁定保护，禁止删除。
      </p>

      {platforms.length === 0 ? (
        <div className="platform-empty-state">暂无可选平台，请先在右上角添加产品平台。</div>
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
                  <div className="platform-meta-tags">
                    <span className={`platform-type-tag ${PLATFORM_TYPE_TAG_CLASS[platform.platform_type] || ""}`}>
                      {platform.platform_type}
                    </span>
                    <span className={`platform-usage-badge ${isUsed ? "is-used" : "is-idle"}`}>
                      {isUsed ? `${platform.certificate_count} 张证书` : "未使用"}
                    </span>
                  </div>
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

      {modalOpen && (
        <PlatformFormModal
          platforms={platforms}
          onAddPlatform={onAddPlatform}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
