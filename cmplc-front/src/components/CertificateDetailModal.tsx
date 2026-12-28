import { useAuth } from "../auth";
import { isEacCertificateType, isEmarkTireCertificateRecord, isWholeCertificate } from "../domain/certificates";
import type { AnnualReviewStatus } from "../domain/annualReview";
import { Icons } from "../icons";
import type { AnnualReviewRecord, Certificate, CertificateBundleExportMode, RecordAttachment } from "../types";
import { CertificateBundleExport } from "./CertificateBundleExport";
import { useDraggableDialog } from "../hooks/useDraggableDialog";
import { normalizeRecordAttachments } from "../utils/attachments";

type CertificateStatusInfo = {
  status: string;
  label: string;
  color: string;
  daysLeft: number | null;
};

type CertificateDetailField = {
  label: string;
  value: string;
  mono?: boolean;
  tone?: string;
};

type CertificateDetailModalProps = {
  certificate: Certificate;
  annualReviewStatus: AnnualReviewStatus;
  annualReviewRecords: AnnualReviewRecord[];
  getStatus: (certificate: Certificate) => CertificateStatusInfo;
  getLinkedComponentCertificates: (certificateId?: number) => Certificate[];
  getParentWholeCertificates: (certificateId?: number) => Certificate[];
  getPairedTireCertificate: (certificateId?: number) => Certificate | null;
  onClose: () => void;
  onEdit: (certificate: Certificate) => void;
  onExportRelations: (certificate: Certificate) => void;
  onExportBundle: (certificate: Certificate, mode: CertificateBundleExportMode) => void;
  exportingBundle?: boolean;
  onSaveAttachment: (attachment?: RecordAttachment) => void;
  onSaveAnnualReviewAttachment?: (recordId: number, attachment: RecordAttachment) => void;
  onOpenFile: (filePath: string | null, fileName?: string | null) => void;
  onSelectCertificate: (certificate: Certificate) => void;
  onAddAnnualReview: (certificate: Certificate, status: AnnualReviewStatus) => void;
  onEditAnnualReview: (certificate: Certificate, record: AnnualReviewRecord) => void;
  onDeleteAnnualReview: (certificate: Certificate, record: AnnualReviewRecord) => void;
};

export function CertificateDetailModal({
  certificate,
  annualReviewStatus,
  annualReviewRecords,
  getStatus,
  getLinkedComponentCertificates,
  getParentWholeCertificates,
  getPairedTireCertificate,
  onClose,
  onEdit,
  onExportRelations,
  onExportBundle,
  exportingBundle = false,
  onSaveAttachment,
  onSaveAnnualReviewAttachment,
  onOpenFile,
  onSelectCertificate,
  onAddAnnualReview,
  onEditAnnualReview,
  onDeleteAnnualReview,
}: CertificateDetailModalProps) {
  const { dialogProps, handleProps } = useDraggableDialog(certificate.id);
  const { canEdit } = useAuth();
  const status = getStatus(certificate);
  const linkedComponents = getLinkedComponentCertificates(certificate.id);
  const linkedPlaceholderCount = linkedComponents.filter((item) => Boolean(item.is_placeholder)).length;
  const parentWholes = getParentWholeCertificates(certificate.id);
  const pairedTire = getPairedTireCertificate(certificate.id);
  const attachments = normalizeRecordAttachments(certificate);
  const detailFields: CertificateDetailField[] = [
    { label: "业务类型", value: certificate.business_type || "" },
    { label: "证书编号", value: certificate.number, mono: true },
    { label: "证书类型", value: certificate.type_name || "未记录" },
    ...(certificate.category ? [{ label: "整理分类", value: certificate.category }] : []),
    { label: "平台分类", value: certificate.platform || "未分类" },
    { label: "状态提醒", value: status.label, tone: status.color },
    { label: "发证日期", value: certificate.issue_date || "未记录", mono: true },
    { label: "有效期截止", value: certificate.is_placeholder ? "待补充" : certificate.expiry_date || "长期有效", mono: !certificate.is_placeholder },
  ];
  if (isEacCertificateType({ kind: certificate.type_kind || "", name: certificate.type_name || "" })) {
    detailFields.push({ label: "证书层级", value: isWholeCertificate(certificate) ? "整机证书" : "零部件证书" });
  }
  if (certificate.manufacturer) detailFields.push({ label: "生产厂家", value: certificate.manufacturer });
  if (certificate.model_type) detailFields.push({ label: "型式(type)", value: certificate.model_type });
  if (certificate.model_variant) detailFields.push({ label: "变型(variant)", value: certificate.model_variant });
  if (certificate.rops_kind) detailFields.push({ label: "ROPS种类", value: certificate.rops_kind });
  if (certificate.tire_code) detailFields.push({ label: "轮胎代号", value: certificate.tire_code });
  if (certificate.tire_ply_rating) detailFields.push({ label: "轮胎层级", value: certificate.tire_ply_rating });
  if (certificate.component_type) {
    detailFields.push({
      label: "零部件类型",
      value: `${certificate.component_type}${certificate.component_detail ? ` (${certificate.component_detail})` : ""}`,
    });
  }
  const reviewSource = annualReviewStatus.source === "type"
    ? "继承证书类型"
    : annualReviewStatus.source === "custom" ? "单证书自定义" : "已关闭";

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div {...dialogProps} className="modal-content draggable-dialog" role="dialog" aria-modal="true" aria-label="证书详细资料" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header dialog-drag-handle" {...handleProps}>
          <h2>证书详细资料</h2>
          <button className="close-btn" onClick={onClose} aria-label="关闭证书详情" title="关闭"><Icons.Close /></button>
        </div>
        <div className="modal-body certificate-detail-body">
          {certificate.is_placeholder && (
            <div className="placeholder-banner" role="note">
              <div className="placeholder-banner-copy">
                <span className="placeholder-banner-icon"><Icons.Info /></span>
                <div>
                  <strong>待补充占位证书</strong>
                  <p>由整机证书按编号自动占位创建，尚未完善名称、零部件细分、有效期及扫描件。</p>
                </div>
              </div>
              {canEdit && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onEdit(certificate)}>
                  立即补全信息
                </button>
              )}
            </div>
          )}
          <section className="certificate-detail-summary">
            <h3>{certificate.name}</h3>
            <dl className="certificate-detail-grid">
              {detailFields.map((field) => (
                <div className="certificate-detail-field" key={field.label}>
                  <dt>{field.label}</dt>
                  <dd className={`${field.mono ? "is-mono" : ""} ${field.tone ? `detail-status ${field.tone}` : ""}`}>
                    {field.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {isWholeCertificate(certificate) && (
            <CertificateBundleExport
              key={certificate.id}
              certificate={certificate}
              components={linkedComponents}
              busy={exportingBundle}
              onExport={onExportBundle}
            />
          )}

          <section className="annual-review-detail-section">
            <div className="detail-section-heading">
              <div>
                <h4>证书年审</h4>
                <p>规则来源：{reviewSource}</p>
              </div>
              {canEdit && annualReviewStatus.kind !== "disabled" && (
                <button className="btn btn-primary btn-sm" onClick={() => onAddAnnualReview(certificate, annualReviewStatus)}>
                  <Icons.Plus /> 登记年审完成
                </button>
              )}
            </div>
            <dl className="certificate-detail-grid annual-review-rule-grid">
              <div className="certificate-detail-field">
                <dt>当前状态</dt>
                <dd><span className={`status-badge ${annualReviewStatus.color}`}>{annualReviewStatus.label}</span></dd>
              </div>
              <div className="certificate-detail-field">
                <dt>基准日期</dt>
                <dd className="is-mono">{annualReviewStatus.anchorDate || "待补下证日期"}</dd>
              </div>
              <div className="certificate-detail-field">
                <dt>年审周期</dt>
                <dd>{annualReviewStatus.intervalMonths ? `每 ${annualReviewStatus.intervalMonths} 个月` : "未启用"}</dd>
              </div>
              <div className="certificate-detail-field">
                <dt>提前提醒</dt>
                <dd>{annualReviewStatus.reminderDays !== null ? `${annualReviewStatus.reminderDays} 天` : "未启用"}</dd>
              </div>
              <div className="certificate-detail-field">
                <dt>下次应审</dt>
                <dd className="is-mono">{annualReviewStatus.nextDueDate || "尚未计算"}</dd>
              </div>
            </dl>
            <div className="annual-review-history">
              <h5>年审历史</h5>
              {annualReviewRecords.length === 0 ? (
                <span className="relation-empty">暂无年审完成记录。</span>
              ) : (
                <div className="table-wrapper">
                  <table className="custom-table">
                    <thead><tr><th>应审日期</th><th>完成日期</th><th>备注</th><th>附件</th><th>操作</th></tr></thead>
                    <tbody>
                      {annualReviewRecords.map((record) => {
                        const reviewAttachments = normalizeRecordAttachments(record);
                        return (
                          <tr key={record.id}>
                            <td className="col-nowrap is-mono">{record.scheduled_due_date}</td>
                            <td className="col-nowrap is-mono">{record.completed_date}</td>
                            <td>{record.notes || "-"}</td>
                            <td>
                              {reviewAttachments.length === 0 ? (
                                <span style={{ color: "var(--text-muted)" }}>-</span>
                              ) : (
                                <div className="review-attachments-cell">
                                  {reviewAttachments.map((att, idx) => (
                                    <div key={att.id ?? `${att.file_path}-${idx}`} className="review-attachment-item">
                                      <button
                                        type="button"
                                        className="review-attachment-link"
                                        title={`预览 ${att.file_name}`}
                                        onClick={() => onOpenFile(att.file_path, att.file_name)}
                                      >
                                        <Icons.File />
                                        <span>{att.file_name}</span>
                                      </button>
                                      {onSaveAnnualReviewAttachment && typeof record.id === "number" && (
                                        <button
                                          type="button"
                                          className="review-attachment-dl"
                                          title={`下载 ${att.file_name}`}
                                          aria-label={`下载年审附件 ${att.file_name}`}
                                          onClick={() => onSaveAnnualReviewAttachment(record.id!, att)}
                                        >
                                          <Icons.Export />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="col-nowrap table-actions-cell">
                              <div className="table-actions">
                                {canEdit && (
                                  <>
                                    <button className="icon-btn" title="编辑年审记录" aria-label="编辑年审记录" onClick={() => onEditAnnualReview(certificate, record)}><Icons.Edit /></button>
                                    <button className="icon-btn icon-btn-danger" title="删除年审记录" aria-label="删除年审记录" onClick={() => onDeleteAnnualReview(certificate, record)}><Icons.Trash /></button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
            <h4 style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "8px" }}>证书关联关系</h4>
            {isWholeCertificate(certificate) && (
              <details key={certificate.id} className="relation-summary">
                <summary>
                  关联证书（{linkedComponents.length}{linkedPlaceholderCount > 0 ? ` · 含 ${linkedPlaceholderCount} 条待补充` : ""}）
                </summary>
                <div className="relation-detail-list">
                {linkedComponents.length === 0 ? (
                  <span className="relation-empty">暂无关联下属证书。</span>
                ) : (
                  linkedComponents.map((item) => (
                    <button key={item.id} className="relation-chip" onClick={() => onSelectCertificate(item)}>
                      <span className="relation-option-main">
                        <span title={item.name}>{item.name}</span>
                        <em>编号: {item.number}</em>
                        <em>类型: {item.type_name || "未记录"} · 平台: {item.platform || "未分类"}</em>
                      </span>
                      <small className={`status-badge ${getStatus(item).color}`}>{getStatus(item).label}</small>
                    </button>
                  ))
                )}
                </div>
              </details>
            )}
            {!isWholeCertificate(certificate) && (
              <div className="relation-detail-list">
                <div className="relation-detail-title">归属整机 / 整车证书</div>
                {parentWholes.length === 0 ? (
                  <span className="relation-empty">暂无归属整机或整车证书。</span>
                ) : (
                  parentWholes.map((item) => (
                    <button key={item.id} className="relation-chip" onClick={() => onSelectCertificate(item)}>
                      <span className="relation-option-main">
                        <span title={item.name}>{item.name}</span>
                        <em title={`型式: ${item.model_type || "未填写"}`}>型式: {item.model_type || "未填写"}</em>
                      </span>
                      <small title={item.number}>{item.number}</small>
                    </button>
                  ))
                )}
              </div>
            )}
            {isEmarkTireCertificateRecord(certificate) && (
              <div className="relation-detail-list" style={{ marginTop: "14px" }}>
                <div className="relation-detail-title">配对轮胎</div>
                {pairedTire ? (
                  <button className="relation-chip" onClick={() => onSelectCertificate(pairedTire)}>
                    <span>{pairedTire.name}</span>
                    <small>{pairedTire.number}</small>
                  </button>
                ) : (
                  <span className="relation-empty">暂无配对轮胎。</span>
                )}
              </div>
            )}
          </div>

          <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
            <h4 style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "8px" }}>备注说明</h4>
            <div className="detail-text" style={{ background: "var(--bg-surface-elevated)", padding: "16px", borderRadius: "var(--radius-md)" }}>
              {certificate.notes ? certificate.notes : <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>无备注</span>}
            </div>
          </div>

          {attachments.length > 0 && (
            <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
              <h4 style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "8px" }}>
                证书扫描件附件（{attachments.length}）
              </h4>
              <div className="detail-attachment-list">
                {attachments.map((att, index) => (
                  <div key={att.id ?? `${att.file_path}-${index}`} className="detail-attachment-row">
                    <div className="attachment-link" style={{ fontSize: "14px" }} onClick={() => onOpenFile(att.file_path, att.file_name)}>
                      <Icons.File />
                      <span title={att.file_name}>{att.file_name}</span>
                    </div>
                    <div className="detail-attachment-btns">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenFile(att.file_path, att.file_name)}>预览</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSaveAttachment(att)}><Icons.Export /> 另存为</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer certificate-detail-footer">
          <button className="btn btn-secondary" onClick={onClose}>关闭</button>
          <button className="btn btn-secondary" onClick={() => onExportRelations(certificate)}>
            <Icons.Export /> 导出关系表
          </button>
          {canEdit && <button className="btn btn-primary" onClick={() => onEdit(certificate)}>{certificate.is_placeholder ? "补全证书信息" : "编辑证书"}</button>}
        </div>
      </div>
    </div>
  );
}
