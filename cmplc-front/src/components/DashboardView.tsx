import { Icons } from "../icons";
import type { AnnualReviewStatus } from "../domain/annualReview";
import type { Certificate, Regulation } from "../types";
import { normalizeRecordAttachments } from "../utils/attachments";

type CertificateStatusInfo = {
  status: string;
  label: string;
  color: string;
  daysLeft: number | null;
};

export type DashboardCertificate = Certificate & {
  statusInfo: CertificateStatusInfo;
  annualReviewStatus: AnnualReviewStatus;
};

type DashboardStats = {
  total: number;
  active: number;
  expiring: number;
  expired: number;
  placeholderCount?: number;
  regsCount: number;
  annualReviewAttention: number;
};

type DashboardViewProps = {
  stats: DashboardStats;
  dashboardAlerts: DashboardCertificate[];
  annualReviewAlerts: DashboardCertificate[];
  regulations: Regulation[];
  onShowRegulations: () => void;
  onShowCertificates: () => void;
  onOpenRegulation: (regulation: Regulation) => void;
  onOpenCertificate: (certificate: Certificate) => void;
  onShowAnnualReviews: () => void;
  onShowPlaceholders?: () => void;
};

export function DashboardView({
  stats,
  dashboardAlerts,
  annualReviewAlerts,
  regulations,
  onShowRegulations,
  onShowCertificates,
  onOpenRegulation,
  onOpenCertificate,
  onShowAnnualReviews,
  onShowPlaceholders,
}: DashboardViewProps) {
  const attentionCount = stats.expiring + stats.expired;
  const placeholderCount = stats.placeholderCount ?? 0;
  return (
    <div className="tab-panel">
      <div className="metrics-rail">
        <div className="stat-card">
          <div className="stat-icon"><Icons.Certificate /></div>
          <div className="stat-info">
            <span className="stat-value">{stats.total}</span>
            <span className="stat-label">总证书数量</span>
          </div>
        </div>
        <div className="stat-card active-certs">
          <div className="stat-icon"><Icons.Certificate /></div>
          <div className="stat-info">
            <span className="stat-value">{stats.active}</span>
            <span className="stat-label">正常证书数</span>
          </div>
        </div>
        <div className="stat-card expiring">
          <div className="stat-icon"><Icons.Certificate /></div>
          <div className="stat-info">
            <span className="stat-value">{stats.expiring}</span>
            <span className="stat-label">临期预警证书</span>
          </div>
        </div>
        <div className="stat-card expired">
          <div className="stat-icon"><Icons.Certificate /></div>
          <div className="stat-info">
            <span className="stat-value">{stats.expired}</span>
            <span className="stat-label">已过期失效数</span>
          </div>
        </div>
        <div className="stat-card annual-review-attention">
          <div className="stat-icon"><Icons.Alert /></div>
          <div className="stat-info">
            <span className="stat-value">{stats.annualReviewAttention}</span>
            <span className="stat-label">年审需关注</span>
          </div>
        </div>
        <button
          type="button"
          className="stat-card stat-card-button placeholder-certs"
          onClick={() => (onShowPlaceholders ? onShowPlaceholders() : onShowCertificates())}
        >
          <div className="stat-icon"><Icons.Edit /></div>
          <div className="stat-info">
            <span className="stat-value">{placeholderCount}</span>
            <span className="stat-label">待补充证书</span>
            {placeholderCount > 0 && <span className="stat-card-cta">去补录 →</span>}
          </div>
        </button>
      </div>

      <div className="dashboard-grid">
        <div className="glass-panel">
          <div className="dashboard-title-row">
            <h3>
              <span>证书年审预警</span>
              {stats.annualReviewAttention > 0 && <span className="badge-count warning">需关注: {stats.annualReviewAttention}</span>}
            </h3>
            {stats.annualReviewAttention > 0 && <button className="btn btn-secondary btn-sm" onClick={onShowAnnualReviews}>查看全部</button>}
          </div>
          {annualReviewAlerts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icons.Healthy /></div>
              <p>当前没有待补日期、临期或逾期的年审任务。</p>
            </div>
          ) : (
            <div className="alert-list">
              {annualReviewAlerts.map((certificate) => (
                <button type="button" key={certificate.id} className={`alert-item annual-review-alert ${certificate.annualReviewStatus.kind}`} onClick={() => onOpenCertificate(certificate)}>
                  <div className="alert-item-info">
                    <span className="alert-item-title">{certificate.name}</span>
                    <span className="alert-item-meta">编号: {certificate.number} | 类型: {certificate.type_name}</span>
                  </div>
                  <div className="alert-item-status">
                    <span className={`status-badge ${certificate.annualReviewStatus.color}`}>{certificate.annualReviewStatus.label}</span>
                    <div className="alert-item-date">应审日: {certificate.annualReviewStatus.nextDueDate || "待补"}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel">
          <div className="dashboard-title-row">
            <h3>
              <span>到期预警与提醒</span>
              {attentionCount > 0 && (
                <span className={`badge-count ${stats.expired > 0 ? "danger" : "warning"}`}>
                  需关注: {attentionCount}
                </span>
              )}
            </h3>
            {attentionCount > dashboardAlerts.length && (
              <button className="btn btn-secondary btn-sm" onClick={onShowCertificates}>查看全部</button>
            )}
          </div>

          {dashboardAlerts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icons.Healthy /></div>
              <p>当前无即将过期或已过期的证书，所有法规状态正常。</p>
            </div>
          ) : (
            <div className="alert-list">
              {dashboardAlerts.map((certificate) => (
                <div key={certificate.id} className={`alert-item ${certificate.statusInfo.status}`}>
                  <div className="alert-item-info">
                    <span className="alert-item-title">{certificate.name}</span>
                    <span className="alert-item-meta">
                      编号: {certificate.number} | 类型: {certificate.type_name}{certificate.category ? ` | 分类: ${certificate.category}` : ""}
                    </span>
                  </div>
                  <div className="alert-item-status">
                    <span className={`days-left ${certificate.statusInfo.status === "expired" ? "danger" : "warning"}`}>
                      {certificate.statusInfo.daysLeft !== null
                        ? certificate.statusInfo.daysLeft < 0
                          ? `过期 ${Math.abs(certificate.statusInfo.daysLeft)} 天`
                          : `剩余 ${certificate.statusInfo.daysLeft} 天`
                        : ""}
                    </span>
                    <div className="alert-item-date">
                      到期日: {certificate.expiry_date}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel dashboard-section">
          <div className="dashboard-title-row">
            <h3>最新收录法规原文 ({stats.regsCount})</h3>
            <button className="btn btn-secondary btn-sm" onClick={onShowRegulations}>
              查看全部
            </button>
          </div>

          {regulations.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icons.EmptyRegulations /></div>
              <p>暂无收录法规，请前往法规收录模块添加。</p>
            </div>
          ) : (
            <div className="alert-list">
              {regulations.slice(0, 5).map((regulation) => (
                <button
                  type="button"
                  key={regulation.id}
                  className="alert-item regulation-alert-item"
                  onClick={() => onOpenRegulation(regulation)}
                >
                  <div className="alert-item-info">
                    <span className="alert-item-title">{regulation.title}</span>
                    <span className="alert-item-meta">
                      地区／体系: {regulation.region} | 类别: {regulation.category}
                    </span>
                  </div>
                  <div>
                    {normalizeRecordAttachments(regulation).length > 0 ? (
                      <span className="status-badge success">有附件</span>
                    ) : (
                      <span className="status-badge warning">无附件</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
