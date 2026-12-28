import type React from "react";
import { useAuth } from "../auth";
import { Icons } from "../icons";
import type { Regulation } from "../types";
import { Pagination } from "./Pagination";
import { normalizeRecordAttachments } from "../utils/attachments";
import { REGULATION_REGIONS } from "../constants";

type ResizableHeaderOptions = {
  min?: number;
  max?: number;
  align?: "left" | "right" | "center";
};

type RegulationsViewProps = {
  searchQuery: string;
  selectedRegion: string;
  selectedCategory: string;
  categories: string[];
  isSelectionMode: boolean;
  selectionMode: "export" | "delete";
  selectedTotal: number;
  selectedCertificateIds: number[];
  selectedRegulationIds: number[];
  allVisibleRegulationsSelected: boolean;
  filteredRegulations: Regulation[];
  page: number;
  pageCount: number;
  pageSize: number;
  totalRegulations: number;
  draggedRegIndex: number | null;
  dragOverRegIndex: number | null;
  onSearchQueryChange: (value: string) => void;
  onSelectedRegionChange: (value: string) => void;
  onSelectedCategoryChange: (value: string) => void;
  onClearFilters: () => void;
  onToggleVisibleRegulations: () => void;
  onExportSelectionPackage: () => void;
  onClearPackageSelection: () => void;
  onExitPackageExportMode: () => void;
  onToggleRegulationSelection: (id?: number) => void;
  onOpenFile: (filePath: string | null, fileName?: string | null) => void;
  onEditRegulation: (regulation: Regulation) => void;
  onDeleteRegulation: (id?: number) => void;
  onDeleteSelectedRegulations: (ids: number[]) => void;
  onRegPointerDown: (event: React.PointerEvent<HTMLTableRowElement>, index: number) => void;
  onRegPointerMove: (event: React.PointerEvent<HTMLTableRowElement>) => void;
  onRegPointerUp: (event: React.PointerEvent<HTMLTableRowElement>) => void;
  onRegPointerCancel: () => void;
  onRegulationRowClick: (event: React.MouseEvent<HTMLTableRowElement>, regulation: Regulation) => void;
  onPageChange: (page: number) => void;
  getColumnWidth: (tableKey: "regulations", columnKey: string) => number;
  columnMinimums: Record<string, number>;
  renderResizableHeader: (
    label: string,
    tableKey: "regulations",
    columnKey: string,
    options?: ResizableHeaderOptions,
  ) => React.ReactNode;
};

export function RegulationsView({
  searchQuery,
  selectedRegion,
  selectedCategory,
  categories,
  isSelectionMode,
  selectionMode,
  selectedTotal,
  selectedCertificateIds,
  selectedRegulationIds,
  allVisibleRegulationsSelected,
  filteredRegulations,
  page,
  pageCount,
  pageSize,
  totalRegulations,
  draggedRegIndex,
  dragOverRegIndex,
  onSearchQueryChange,
  onSelectedRegionChange,
  onSelectedCategoryChange,
  onClearFilters,
  onToggleVisibleRegulations,
  onExportSelectionPackage,
  onClearPackageSelection,
  onExitPackageExportMode,
  onToggleRegulationSelection,
  onOpenFile,
  onEditRegulation,
  onDeleteRegulation,
  onDeleteSelectedRegulations,
  onRegPointerDown,
  onRegPointerMove,
  onRegPointerUp,
  onRegPointerCancel,
  onRegulationRowClick,
  onPageChange,
  getColumnWidth,
  columnMinimums,
  renderResizableHeader,
}: RegulationsViewProps) {
  const { canEdit } = useAuth();
  const getEffectiveColumnWidth = (columnKey: string) =>
    Math.max(getColumnWidth("regulations", columnKey), columnMinimums[columnKey] ?? 0);
  const visibleColumnKeys = [
    ...(isSelectionMode ? ["select"] : []),
    "title",
    "region",
    "category",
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
            placeholder="输入法规标题或正文关键字搜索..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            aria-label="搜索法规"
          />
        </div>

        <select
          className="form-control select-control filter-select filter-select-lg"
          value={selectedRegion}
          onChange={(e) => onSelectedRegionChange(e.target.value)}
        >
          <option value="">全部地区／体系</option>
          {REGULATION_REGIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>

        <select
          className="form-control select-control filter-select filter-select-lg"
          value={selectedCategory}
          onChange={(e) => onSelectedCategoryChange(e.target.value)}
        >
          <option value="">全部类别</option>
          {categories.map((category) => (
            <option key={category} value={category}>{category}</option>
          ))}
        </select>

        {(searchQuery || selectedRegion || selectedCategory) && (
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
            <button className="btn btn-secondary btn-sm" onClick={onToggleVisibleRegulations}>
              {allVisibleRegulationsSelected ? "取消选择当前法规" : "选择当前法规"}
            </button>
            {selectionMode === "export" && (
              <button className="btn btn-primary btn-sm" onClick={onExportSelectionPackage} disabled={selectedTotal === 0}>
                <Icons.Export /> 导出选中
              </button>
            )}
            {canEdit && selectionMode === "delete" && selectedRegulationIds.length > 0 && (
              <button className="btn btn-danger-solid btn-sm" onClick={() => onDeleteSelectedRegulations(selectedRegulationIds)}>
                <Icons.Trash /> 删除选中法规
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

      {totalRegulations === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icons.EmptyRegulations /></div>
          <p>没有找到符合筛选条件的法规条目。</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="custom-table" style={{ width: tableWidth }}>
            <colgroup>
              {isSelectionMode && <col style={{ width: getEffectiveColumnWidth("select") }} />}
              <col style={{ width: getEffectiveColumnWidth("title") }} />
              <col style={{ width: getEffectiveColumnWidth("region") }} />
              <col style={{ width: getEffectiveColumnWidth("category") }} />
              <col style={{ width: getEffectiveColumnWidth("importedAt") }} />
              <col style={{ width: getEffectiveColumnWidth("importedBy") }} />
              <col style={{ width: getEffectiveColumnWidth("attachment") }} />
              <col style={{ width: getEffectiveColumnWidth("actions") }} />
            </colgroup>
            <thead>
              <tr>
                {isSelectionMode && (
                  <th className="export-select-col">
                    <input
                      type="checkbox"
                      checked={allVisibleRegulationsSelected}
                      onChange={onToggleVisibleRegulations}
                      aria-label="选择当前法规"
                    />
                  </th>
                )}
                {renderResizableHeader("法规标题", "regulations", "title", { min: columnMinimums.title, max: 1200 })}
                {renderResizableHeader("适用地区／体系", "regulations", "region", { min: columnMinimums.region, max: 1200 })}
                {renderResizableHeader("法规分类", "regulations", "category", { min: columnMinimums.category, max: 1200 })}
                {renderResizableHeader("导入时间", "regulations", "importedAt", { min: columnMinimums.importedAt, max: 1200 })}
                {renderResizableHeader("导入者", "regulations", "importedBy", { min: columnMinimums.importedBy, max: 1200 })}
                {renderResizableHeader("原文附件", "regulations", "attachment", { min: columnMinimums.attachment, max: 1200 })}
                {renderResizableHeader("操作", "regulations", "actions", { min: columnMinimums.actions, max: 220, align: "right" })}
              </tr>
            </thead>
            <tbody>
              {filteredRegulations.map((regulation, index) => (
                <tr
                  key={regulation.id}
                  data-reg-index={index}
                  onPointerDown={(event) => onRegPointerDown(event, index)}
                  onPointerMove={onRegPointerMove}
                  onPointerUp={onRegPointerUp}
                  onPointerCancel={onRegPointerCancel}
                  onClick={(event) => onRegulationRowClick(event, regulation)}
                  className={`draggable-row ${draggedRegIndex === index ? "dragging-item" : ""} ${dragOverRegIndex === index ? "drag-over-item" : ""}`}
                >
                  {isSelectionMode && (
                    <td
                      className="col-nowrap export-select-cell"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={typeof regulation.id === "number" && selectedRegulationIds.includes(regulation.id)}
                        onChange={() => onToggleRegulationSelection(regulation.id)}
                        aria-label={`选择法规 ${regulation.title}`}
                      />
                    </td>
                  )}
                  <td className="col-name">
                    <div className="table-primary-cell">
                      <span className="row-grip" title="拖动排序"><Icons.Grip /></span>
                      <span title={regulation.title}>{regulation.title}</span>
                    </div>
                  </td>
                  <td className="col-nowrap">
                    <span className="status-badge info" title={regulation.region}>{regulation.region}</span>
                  </td>
                  <td className="col-nowrap"><span className="table-cell-text" title={regulation.category}>{regulation.category}</span></td>
                  <td className="col-nowrap" style={{ fontFamily: "var(--font-mono)", fontSize: "13px" }}>
                    <span className="table-cell-text" title={regulation.created_at || undefined}>{regulation.created_at || "-"}</span>
                  </td>
                  <td className="col-nowrap">
                    <span className="table-cell-text" title={regulation.created_by_name || undefined}>
                      {regulation.created_by_name || <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>-</span>}
                    </span>
                  </td>
                  <td className="col-attachment">
                    {(() => {
                      const attachments = normalizeRecordAttachments(regulation);
                      if (attachments.length === 0) {
                        return <span style={{ color: "var(--text-muted)", fontSize: "13px" }}>无原文</span>;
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
                  <td className="table-actions-cell">
                    <div className="table-actions" onClick={(event) => event.stopPropagation()}>
                      {canEdit && (
                        <>
                          <button className="icon-btn" title="编辑法规" aria-label={`编辑法规 ${regulation.title}`} onClick={() => onEditRegulation(regulation)}>
                            <Icons.Edit />
                          </button>
                          <button className="icon-btn icon-btn-danger" title="删除法规" aria-label={`删除法规 ${regulation.title}`} onClick={() => onDeleteRegulation(regulation.id)}>
                            <Icons.Trash />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalRegulations > 0 && (
        <Pagination
          page={page}
          pageCount={pageCount}
          pageSize={pageSize}
          totalItems={totalRegulations}
          itemLabel="法规"
          onPageChange={onPageChange}
        />
      )}
    </div>
  );
}
