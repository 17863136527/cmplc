import { useAuth } from "../auth";
import { Icons } from "../icons";
import type { CertificateNumberConflictGroup, CertificateType, PlatformItem } from "../types";
import type { ThemeMode } from "../hooks/useTheme";
import { PlatformSettingsSection } from "./PlatformSettingsSection";
import { OperationLogSection } from "./OperationLogSection";

type SettingsViewProps = {
  certificateTypes: CertificateType[];
  platforms: PlatformItem[];
  numberConflicts: CertificateNumberConflictGroup[];
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onNewType: () => void;
  onEditType: (type: CertificateType) => void;
  onDeleteType: (id?: number) => void;
  onAddPlatform: (name: string) => Promise<boolean>;
  onDeletePlatform: (platform: PlatformItem) => void;
  onImportPackage: () => void;
  onEditConflictCertificate: (id: number) => void;
  onDeleteConflictCertificate: (id: number) => void;
};

export function SettingsView({
  certificateTypes,
  platforms,
  numberConflicts,
  themeMode,
  onThemeChange,
  onNewType,
  onEditType,
  onDeleteType,
  onAddPlatform,
  onDeletePlatform,
  onImportPackage,
  onEditConflictCertificate,
  onDeleteConflictCertificate,
}: SettingsViewProps) {
  const { canEdit } = useAuth();
  return (
    <div className="settings-page tab-panel">
      <div className="settings-section">
        <div className="settings-section-title">
          <span>证书类型模版维护</span>
          {canEdit && (
            <button className="btn btn-primary btn-sm" onClick={onNewType}>
              <Icons.Plus /> 添加新类型
            </button>
          )}
        </div>
        <p className="settings-description">
          配置证书的默认有效期、到期提醒和年审规则。单张证书可以继承、自定义或关闭类型年审规则。
        </p>

        <div className="table-wrapper">
          <table className="custom-table">
            <thead>
              <tr>
                <th>类型名称</th>
                <th>默认有效期</th>
                <th>到期提前警报天数</th>
                <th>默认年审规则</th>
                <th style={{ width: "120px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {certificateTypes.map((type) => (
                <tr key={type.id}>
                  <td style={{ fontWeight: 600 }}>{type.name}</td>
                  <td>
                    {type.default_validity_months !== null ? (
                      <span>{type.default_validity_months} 个月 ({type.default_validity_months / 12} 年)</span>
                    ) : (
                      <span className="perpetual">长期有效 (无固定有效期)</span>
                    )}
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)" }}>{type.reminder_days} 天</td>
                  <td>
                    {type.annual_review_enabled ? (
                      <span className="status-badge success">每 {type.annual_review_interval_months} 个月 / 提前 {type.annual_review_reminder_days} 天</span>
                    ) : (
                      <span className="status-badge neutral">未启用（预设 {type.annual_review_interval_months} 月 / {type.annual_review_reminder_days} 天）</span>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {canEdit && (
                      <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => onEditType(type)}>
                          <Icons.Edit />
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => onDeleteType(type.id)}>
                          <Icons.Trash />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PlatformSettingsSection
        platforms={platforms}
        canEdit={canEdit}
        onAddPlatform={onAddPlatform}
        onDeletePlatform={onDeletePlatform}
      />

      <OperationLogSection />

      {numberConflicts.length > 0 && (
        <div className="settings-section">
          <div className="settings-section-title"><span>历史证书编号冲突</span></div>
          <p className="settings-description">以下记录来自历史数据。请为每条记录改为唯一编号或删除，全部清理后系统会自动启用数据库唯一约束。</p>
          {numberConflicts.map((group) => (
            <div key={group.normalized_number} className="number-conflict-group">
              <strong>标准化编号：{group.normalized_number}</strong>
              {group.certificates.map((certificate) => (
                <div key={certificate.id} className="number-conflict-row">
                  <span>{certificate.number} / {certificate.name} / {certificate.certificate_type}</span>
                  <div className="number-conflict-actions">
                    {canEdit && (
                      <>
                        <button className="btn btn-secondary btn-sm" onClick={() => onEditConflictCertificate(certificate.id)} aria-label={`编辑 ${certificate.number}`} title="编辑"><Icons.Edit /></button>
                        <button className="btn btn-danger btn-sm" onClick={() => onDeleteConflictCertificate(certificate.id)} aria-label={`删除 ${certificate.number}`} title="删除"><Icons.Trash /></button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="settings-section">
        <div className="settings-section-title">
          <span>系统外观主题</span>
        </div>
        <p className="settings-description">
          选择管理系统的显示外观，支持明亮模式、深色模式或随系统自动切换。
        </p>
        <div className="theme-segmented-control" role="group" aria-label="系统外观主题">
          <button
            className={`btn ${themeMode === "system" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => onThemeChange("system")}
          >
            <Icons.ThemeSystem /> 跟随系统
          </button>
          <button
            className={`btn ${themeMode === "light" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => onThemeChange("light")}
          >
            <Icons.ThemeLight /> 明亮模式
          </button>
          <button
            className={`btn ${themeMode === "dark" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => onThemeChange("dark")}
          >
            <Icons.ThemeDark /> 深色模式
          </button>
        </div>
      </div>

      {canEdit && (
        <div className="settings-section">
          <div className="settings-section-title">
            <span>分享包导入</span>
          </div>
          <div className="backup-actions-grid">
            <div className="backup-card">
              <div className="backup-card-icon"><Icons.Import /></div>
              <h4>导入单文件分享包</h4>
              <p>
                导入 `.tcbackup` 单文件包，系统会按增量方式合并数据。遇到已有证书编号或同名法规时将跳过，并在导入报告中列出。
              </p>
              <button className="btn btn-primary" style={{ marginTop: "auto" }} onClick={onImportPackage}>
                <Icons.Import /> 增量导入分享包
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
