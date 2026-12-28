import type React from "react";
import {
  BUSINESS_TYPES,
  EMARK_CERTIFICATE_CATEGORIES,
  EMARK_COMPONENT_DETAIL_OPTIONS,
  EMARK_COMPONENT_TYPES,
} from "../constants";
import { useAuth } from "../auth";
import { isEmarkCertificateType, isEmarkTireCertificateRecord, isRopsCertificateType } from "../domain/certificates";
import type { AnnualReviewStatus } from "../domain/annualReview";
import { Icons } from "../icons";
import type { Certificate, CertificateType } from "../types";
import { Pagination } from "./Pagination";
import { normalizeRecordAttachments } from "../utils/attachments";

type CertificateStatusInfo = {
  status: string;
  label: string;
  color: string;
  daysLeft: number | null;
};

export type CertificateListItem = Certificate & {
  statusInfo: CertificateStatusInfo;
  annualReviewStatus: AnnualReviewStatus;
};

type ResizableHeaderOptions = {
  min?: number;
  max?: number;
  align?: "left" | "right" | "center";
};

type CertificatesViewProps = {
  searchQuery: string;
  selectedType: string;
  selectedEmarkCategory: string;
  selectedComponentType: string;
  selectedComponentDetail: string;
  selectedRopsKind: string;
  selectedPlatform: string;
  selectedBusinessType?: string;
  selectedCertCategory?: string;
  selectedCreatedBy?: string;
  annualReviewFocus: boolean;
  placeholderOnly?: boolean;
  placeholderCount?: number;
  certificateTypes: CertificateType[];
  platforms: string[];
  categoryOptions?: string[];
  isSelectionMode: boolean;
  selectionMode: "export" | "delete";
  selectedTotal: number;
  selectedCertificateIds: number[];
  selectedRegulationIds: number[];
  allVisibleCertificatesSelected: boolean;
  filteredCertificates: CertificateListItem[];
  page: number;
  pageCount: number;
  pageSize: number;
  totalCertificates: number;
  draggedCertIndex: number | null;
  dragOverCertIndex: number | null;
  onSearchQueryChange: (value: string) => void;
  onSelectedTypeChange: (value: string) => void;
  onSelectedEmarkCategoryChange: (value: string) => void;
  onSelectedComponentTypeChange: (value: string) => void;
  onSelectedComponentDetailChange: (value: string) => void;
  onSelectedRopsKindChange: (value: string) => void;
  onSelectedPlatformChange: (value: string) => void;
  onSelectedBusinessTypeChange?: (value: string) => void;
  onSelectedCertCategoryChange?: (value: string) => void;
  onSelectedCreatedByChange?: (value: string) => void;
  onPlaceholderOnlyChange?: (value: boolean) => void;
  onClearFilters: () => void;
  onToggleVisibleCertificates: () => void;
  onExportSelectionPackage: () => void;
  onClearPackageSelection: () => void;
  onExitPackageExportMode: () => void;
  onToggleCertificateSelection: (id?: number) => void;
  onOpenFile: (filePath: string | null, fileName?: string | null) => void;
  onEditCertificate: (certificate: Certificate) => void;
  onDeleteCertificate: (id?: number) => void;
  onDeleteSelectedCertificates: (ids: number[]) => void;
  onCertPointerDown: (event: React.PointerEvent<HTMLTableRowElement>, index: number) => void;
  onCertPointerMove: (event: React.PointerEvent<HTMLTableRowElement>) => void;
  onCertPointerUp: (event: React.PointerEvent<HTMLTableRowElement>) => void;
  onCertPointerCancel: () => void;
  onCertificateRowClick: (event: React.MouseEvent<HTMLTableRowElement>, certificate: CertificateListItem) => void;
  onPageChange: (page: number) => void;
  getPairedTireCertificate: (certificateId?: number) => Certificate | null;
  getColumnWidth: (tableKey: "certificates", columnKey: string) => number;
  columnMinimums: Record<string, number>;
  renderResizableHeader: (
    label: string,
    tableKey: "certificates",
    columnKey: string,
    options?: ResizableHeaderOptions,
  ) => React.ReactNode;
};

export function CertificatesView({
  searchQuery,
  selectedType,
  selectedEmarkCategory,
  selectedComponentType,
  selectedComponentDetail,
  selectedRopsKind,
  selectedPlatform,
  selectedBusinessType = "",
  selectedCertCategory = "",
  selectedCreatedBy = "",
  annualReviewFocus,
  placeholderOnly = false,
  placeholderCount = 0,
  certificateTypes,
  categoryOptions = [],
  isSelectionMode,
  selectionMode,
  selectedTotal,
  selectedCertificateIds,
  selectedRegulationIds,
  allVisibleCertificatesSelected,
  filteredCertificates,
  page,
  pageCount,
  pageSize,
  totalCertificates,
  draggedCertIndex,
  dragOverCertIndex,
  onSearchQueryChange,
  onSelectedTypeChange,
  onSelectedEmarkCategoryChange,
  onSelectedComponentTypeChange,
  onSelectedComponentDetailChange,
  onSelectedRopsKindChange,
  onSelectedPlatformChange,
  onSelectedBusinessTypeChange,
  onSelectedCertCategoryChange,
  onSelectedCreatedByChange,
  onPlaceholderOnlyChange,
  onClearFilters,
  onToggleVisibleCertificates,
  onExportSelectionPackage,
  onClearPackageSelection,
  onExitPackageExportMode,
  onToggleCertificateSelection,
  onOpenFile,
  onEditCertificate,
  onDeleteCertificate,
  onDeleteSelectedCertificates,
  onCertPointerDown,
  onCertPointerMove,
  onCertPointerUp,
  onCertPointerCancel,
  onCertificateRowClick,
  onPageChange,
  getPairedTireCertificate,
  getColumnWidth,
  columnMinimums,
  renderResizableHeader,
}: CertificatesViewProps) {
  const { canEdit } = useAuth();
  const selectedCertificateType = certificateTypes.find((item) => item.id === Number(selectedType));
  const isEmark = isEmarkCertificateType(selectedCertificateType);
  const isRops = isRopsCertificateType(selectedCertificateType);
  const componentDetailOptions = isEmark && selectedEmarkCategory === "零部件证书"
    ? EMARK_COMPONENT_DETAIL_OPTIONS[selectedComponentType] || []
    : [];
  const hasFilters = Boolean(
    searchQuery
      || selectedType
      || selectedEmarkCategory
      || selectedComponentType
      || selectedComponentDetail
      || selectedRopsKind
      || selectedPlatform
      || selectedBusinessType
      || selectedCertCategory
      || selectedCreatedBy
      || annualReviewFocus
      || placeholderOnly,
  );
  const getEffectiveColumnWidth = (columnKey: string) =>
    Math.max(getColumnWidth("certificates", columnKey), columnMinimums[columnKey] ?? 0);
  const visibleColumnKeys = [
    "businessType",
    ...(isSelectionMode ? ["select"] : []),
    "name",
    "number",
    "type",
    "category",
    "platform",
    "expiry",
    "annualReview",
    "status",
    "importedAt",
    "importedBy",
    "attachment",
    "actions",
  ];
  const tableWidth = visibleColumnKeys.reduce((total, columnKey) => total + getEffectiveColumnWidth(columnKey), 0);

  return (
    <div className="glass-panel tab-panel list-panel">
      <div className="filter-bar">
        <div className="search-input-wrapper">
          <Icons.Search />
          <input
            type="text"
            className="form-control"
            placeholder="搜索证书名称、证书编号或备注..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            aria-label="搜索证书"
          />
        </div>

        <select
          className="form-control select-control filter-select filter-select-md"
          value={selectedType}
          onChange={(e) => onSelectedTypeChange(e.target.value)}
          aria-label="证书类型筛选"
        >
          <option value="">全部证书类型</option>
          {certificateTypes.map((type) => (
            <option key={type.id} value={type.id}>{type.name}</option>
          ))}
        </select>

        {isEmark && (
          <select
            className="form-control select-control filter-select filter-select-md"
            value={selectedEmarkCategory}
            onChange={(e) => onSelectedEmarkCategoryChange(e.target.value)}
            aria-label="证书分类筛选"
          >
            <option value="">全部证书分类</option>
            {EMARK_CERTIFICATE_CATEGORIES.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        )}

        {isEmark && selectedEmarkCategory === "零部件证书" && (
          <select
            className="form-control select-control filter-select filter-select-md"
            value={selectedComponentType}
            onChange={(e) => onSelectedComponentTypeChange(e.target.value)}
            aria-label="零部件类型筛选"
          >
            <option value="">全部零部件类型</option>
            {EMARK_COMPONENT_TYPES.map((componentType) => (
              <option key={componentType} value={componentType}>{componentType}</option>
            ))}
          </select>
        )}

        {componentDetailOptions.length > 0 && (
          <select
            className="form-control select-control filter-select filter-select-md"
            value={selectedComponentDetail}
            onChange={(e) => onSelectedComponentDetailChange(e.target.value)}
            aria-label="零部件细分筛选"
          >
            <option value="">全部零部件细分</option>
            {componentDetailOptions.map((detail) => (
              <option key={detail} value={detail}>{detail}</option>
            ))}
          </select>
        )}

        {isRops && (
          <select
            className="form-control select-control filter-select filter-select-md"
            value={selectedRopsKind}
            onChange={(e) => onSelectedRopsKindChange(e.target.value)}
            aria-label="ROPS种类筛选"
          >
            <option value="">全部ROPS种类</option>
            {EMARK_COMPONENT_DETAIL_OPTIONS["翻车保护结构(ROPS)"].map((ropsKind) => (
              <option key={ropsKind} value={ropsKind}>{ropsKind}</option>
            ))}
          </select>
        )}

        <input
          type="text"
          className="form-control filter-select filter-select-md"
          placeholder="平台分类模糊查询"
          value={selectedPlatform}
          onChange={(e) => onSelectedPlatformChange(e.target.value)}
          aria-label="平台分类筛选"
        />

        <select
          className="form-control select-control filter-select filter-select-md"
          value={selectedBusinessType}
          onChange={(e) => onSelectedBusinessTypeChange?.(e.target.value)}
          aria-label="业务类型筛选"
        >
          <option value="">全部业务类型</option>
          {BUSINESS_TYPES.map((businessType) => (
            <option key={businessType} value={businessType}>{businessType}</option>
          ))}
        </select>

        <select
          className="form-control select-control filter-select filter-select-md"
          value={selectedCertCategory}
          onChange={(e) => onSelectedCertCategoryChange?.(e.target.value)}
          aria-label="整理分类筛选"
        >
          <option value="">全部整理分类</option>
          {categoryOptions.map((category) => (
            <option key={category} value={category}>{category}</option>
          ))}
        </select>

        <input
          type="text"
          className="form-control filter-select filter-select-md"
          placeholder="录入人姓名/账号模糊查询"
          value={selectedCreatedBy}
          onChange={(e) => onSelectedCreatedByChange?.(e.target.value)}
          aria-label="录入人筛选"
        />

        {onPlaceholderOnlyChange && (placeholderCount > 0 || placeholderOnly) && (
          <button
            type="button"
            className={`placeholder-filter-pill ${placeholderOnly ? "is-active" : ""}`}
            aria-pressed={placeholderOnly}
            onClick={() => onPlaceholderOnlyChange(!placeholderOnly)}
          >
            <span>待补充</span>
            <span className="placeholder-filter-count">{placeholderCount}</span>
          </button>
        )}

        {hasFilters && (
          <div className="filter-actions">
            <button className="btn btn-secondary" onClick={onClearFilters}>
              清除过滤
            </button>
          </div>
        )}
      </div>

      {isSelectionMode && (
        <div className="selection-toolbar">
          <div className="selection-summary">
            {selectionMode === "delete" ? "已进入批量删除模式" : "已进入导出模式"}，已选 {selectedTotal} 项
            {selectedTotal > 0 && (
              <span>（证书 {selectedCertificateIds.length}，法规 {selectedRegulationIds.length}）</span>
            )}
          </div>
          <div className="selection-actions">
            <button className="btn btn-secondary btn-sm" onClick={onToggleVisibleCertificates}>
              {allVisibleCertificatesSelected ? "取消选择当前证书" : "选择当前证书"}
            </button>
            {selectionMode === "export" && (
              <button className="btn btn-primary btn-sm" onClick={onExportSelectionPackage} disabled={selectedTotal === 0}>
                <Icons.Export /> 导出选中
              </button>
            )}
            {canEdit && selectionMode === "delete" && selectedCertificateIds.length > 0 && (
              <button className="btn btn-danger-solid btn-sm" onClick={() => onDeleteSelectedCertificates(selectedCertificateIds)}>
                <Icons.Trash /> 删除选中证书
              </button>
            )}
            {selectedTotal > 0 && (
              <button className="btn btn-secondary btn-sm" onClick={onClearPackageSelection}>
                清空选择
              </button>
            )}
            <button className="btn btn-secondary btn-sm" onClick={onExitPackageExportMode}>
              {selectionMode === "delete" ? "退出删除" : "退出导出"}
            </button>
          </div>
        </div>
      )}

      {totalCertificates === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icons.EmptyCertificates /></div>
          <p>没有找到符合条件的证书条目，或证书库为空。</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="custom-table" style={{ width: tableWidth }}>
            <colgroup>
              <col style={{ width: getEffectiveColumnWidth("businessType") }} />
              {isSelectionMode && <col style={{ width: getEffectiveColumnWidth("select") }} />}
              <col style={{ width: getEffectiveColumnWidth("name") }} />
              <col style={{ width: getEffectiveColumnWidth("number") }} />
              <col style={{ width: getEffectiveColumnWidth("type") }} />
              <col style={{ width: getEffectiveColumnWidth("category") }} />
              <col style={{ width: getEffectiveColumnWidth("platform") }} />
              <col style={{ width: getEffectiveColumnWidth("expiry") }} />
              <col style={{ width: getEffectiveColumnWidth("annualReview") }} />
              <col style={{ width: getEffectiveColumnWidth("status") }} />
              <col style={{ width: getEffectiveColumnWidth("importedAt") }} />
              <col style={{ width: getEffectiveColumnWidth("importedBy") }} />
              <col style={{ width: getEffectiveColumnWidth("attachment") }} />
              <col style={{ width: getEffectiveColumnWidth("actions") }} />
            </colgroup>
            <thead>
              <tr>
                {renderResizableHeader("业务类型", "certificates", "businessType", { min: columnMinimums.businessType, max: 1200 })}
                {isSelectionMode && (
                  <th className="export-select-col">
                    <input
                      type="checkbox"
                      checked={allVisibleCertificatesSelected}
                      onChange={onToggleVisibleCertificates}
                      aria-label="选择当前证书"
                    />
                  </th>
                )}
                {renderResizableHeader("证书名称", "certificates", "name", { min: columnMinimums.name, max: 1200 })}
                {renderResizableHeader("证书编号", "certificates", "number", { min: columnMinimums.number, max: 1200 })}
                {renderResizableHeader("类型", "certificates", "type", { min: columnMinimums.type, max: 1200 })}
                {renderResizableHeader("整理分类", "certificates", "category", { min: columnMinimums.category, max: 1200 })}
                {renderResizableHeader("平台分类", "certificates", "platform", { min: columnMinimums.platform, max: 1200 })}
                {renderResizableHeader("有效期截止", "certificates", "expiry", { min: columnMinimums.expiry, max: 1200 })}
                {renderResizableHeader("下次年审", "certificates", "annualReview", { min: columnMinimums.annualReview, max: 1200 })}
                {renderResizableHeader("状态提醒", "certificates", "status", { min: columnMinimums.status, max: 1200 })}
                {renderResizableHeader("导入时间", "certificates", "importedAt", { min: columnMinimums.importedAt, max: 1200 })}
                {renderResizableHeader("导入者", "certificates", "importedBy", { min: columnMinimums.importedBy, max: 1200 })}
                {renderResizableHeader("扫描件", "certificates", "attachment", { min: columnMinimums.attachment, max: 1200 })}
                {renderResizableHeader("操作", "certificates", "actions", { min: columnMinimums.actions, max: 220, align: "right" })}
              </tr>
            </thead>
            <tbody>
              {filteredCertificates.map((certificate, index) => {
                const pairedTire = getPairedTireCertificate(certificate.id);
                return (
                  <tr
                    key={certificate.id}
                    data-cert-index={index}
                    onPointerDown={(event) => onCertPointerDown(event, index)}
                    onPointerMove={onCertPointerMove}
                    onPointerUp={onCertPointerUp}
                    onPointerCancel={onCertPointerCancel}
                    onClick={(event) => onCertificateRowClick(event, certificate)}
                    className={`draggable-row ${certificate.is_placeholder ? "is-placeholder-row" : ""} ${draggedCertIndex === index ? "dragging-item" : ""} ${dragOverCertIndex === index ? "drag-over-item" : ""}`}
                  >
                    <td className="col-nowrap"><span className="table-cell-text">{certificate.business_type || ""}</span></td>
                    {isSelectionMode && (
                      <td
                        className="col-nowrap export-select-cell"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={typeof certificate.id === "number" && selectedCertificateIds.includes(certificate.id)}
                          onChange={() => onToggleCertificateSelection(certificate.id)}
                          aria-label={`选择证书 ${certificate.name}`}
                        />
                      </td>
                    )}
                    <td className="col-name">
                      <div className="table-primary-cell">
                        <span className="row-grip" title="拖动排序"><Icons.Grip /></span>
                        <span title={certificate.name}>{certificate.name}</span>
                      </div>
                      {certificate.manufacturer && (
                        <div className="table-secondary-line" title={`厂商: ${certificate.manufacturer}`}>
                          厂商: {certificate.manufacturer}
                        </div>
                      )}
                      {(certificate.model_type || certificate.model_variant) && (
                        <div className="table-secondary-line" title={`型式/变型: ${[certificate.model_type, certificate.model_variant].filter(Boolean).join(" / ")}`}>
                          型式/变型: {[certificate.model_type, certificate.model_variant].filter(Boolean).join(" / ")}
                        </div>
                      )}
                      {(certificate.rops_kind || certificate.tire_code || certificate.tire_ply_rating) && (
                        <div className="table-secondary-line" title={[certificate.rops_kind, certificate.tire_code, certificate.tire_ply_rating].filter(Boolean).join(" / ")}>
                          {[certificate.rops_kind, certificate.tire_code, certificate.tire_ply_rating].filter(Boolean).join(" / ")}
                        </div>
                      )}
                      {isEmarkTireCertificateRecord(certificate) && pairedTire && (
                        <div className="table-secondary-line" title={`配对: ${pairedTire.number}`}>
                          配对: {pairedTire.number}
                        </div>
                      )}
                    </td>
                    <td className="col-number"><span className="table-cell-text" title={certificate.number}>{certificate.number}</span></td>
                    <td className="col-nowrap">
                      <span className="status-badge info" title={certificate.type_name}>{certificate.type_name}</span>
                    </td>
                    <td className="col-nowrap"><span className="table-cell-text" title={certificate.category || "—"}>{certificate.category || "—"}</span></td>
                    <td className="col-nowrap" style={{ fontWeight: 600, color: "var(--text-secondary)" }}>
                      <span className="table-cell-text" title={certificate.platform || undefined}>
                        {certificate.platform || <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>-</span>}
                      </span>
                    </td>
                    <td className="col-nowrap" style={{ fontFamily: "var(--font-mono)", fontSize: "13px" }}>
                      <span className="table-cell-text" title={certificate.is_placeholder ? "待补充" : certificate.expiry_date || "长期有效"}>
                        {certificate.is_placeholder
                          ? <span className="placeholder-expiry-text">待补充</span>
                          : certificate.expiry_date ? certificate.expiry_date : <span className="perpetual">长期有效</span>}
                      </span>
                    </td>
                    <td className="col-nowrap annual-review-cell">
                      {certificate.annualReviewStatus.nextDueDate && (
                        <span className="annual-review-date">{certificate.annualReviewStatus.nextDueDate}</span>
                      )}
                      <span className={`status-badge ${certificate.annualReviewStatus.color}`} title={certificate.annualReviewStatus.label}>
                        {certificate.annualReviewStatus.label}
                      </span>
                    </td>
                    <td className="col-nowrap">
                      <span className={`status-badge ${certificate.statusInfo.color}`} title={certificate.statusInfo.label}>
                        {certificate.statusInfo.label}
                      </span>
                    </td>
                    <td className="col-nowrap" style={{ fontFamily: "var(--font-mono)", fontSize: "13px" }}>
                      <span className="table-cell-text" title={certificate.created_at || undefined}>{certificate.created_at || "-"}</span>
                    </td>
                    <td className="col-nowrap">
                      <span className="table-cell-text" title={certificate.created_by_name || undefined}>
                        {certificate.created_by_name || <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>-</span>}
                      </span>
                    </td>
                    <td className="col-attachment">
                      {(() => {
                        const attachments = normalizeRecordAttachments(certificate);
                        if (attachments.length === 0) {
                          return <span style={{ color: "var(--text-muted)", fontSize: "13px" }}>无扫描件</span>;
                        }
                        const primary = attachments[0];
                        return (
                          <div className="attachment-link" onClick={() => onOpenFile(primary.file_path, primary.file_name)}>
                            <Icons.File />
                            <span className="table-cell-text" title={attachments.map((item) => item.file_name).join(" / ")}>
                              {primary.file_name}
                            </span>
                            {attachments.length > 1 && (
                              <span className="attachment-count-badge" title={`共 ${attachments.length} 个附件`}>
                                +{attachments.length - 1}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="col-nowrap table-actions-cell">
                      <div className="table-actions" onClick={(event) => event.stopPropagation()}>
                        {canEdit && (
                          <>
                            <button className="icon-btn" title={certificate.is_placeholder ? "补全占位证书" : "编辑证书"} aria-label={`${certificate.is_placeholder ? "补全占位证书" : "编辑证书"} ${certificate.name}`} onClick={() => onEditCertificate(certificate)}>
                              <Icons.Edit />
                            </button>
                            <button className="icon-btn icon-btn-danger" title="删除证书" aria-label={`删除证书 ${certificate.name}`} onClick={() => onDeleteCertificate(certificate.id)}>
                              <Icons.Trash />
                            </button>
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
      {totalCertificates > 0 && (
        <Pagination
          page={page}
          pageCount={pageCount}
          pageSize={pageSize}
          totalItems={totalCertificates}
          itemLabel="证书"
          onPageChange={onPageChange}
        />
      )}
    </div>
  );
}
