import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { OPERATION_ACTION_LABELS, OPERATION_TARGET_LABELS } from "../constants";
import { Icons } from "../icons";
import type { OperationLog } from "../types";
import { DEFAULT_PAGE_SIZE, getPageCount, paginateItems } from "../utils/pagination";
import { Pagination } from "./Pagination";

export function OperationLogSection() {
  const [logs, setLogs] = useState<OperationLog[]>([]);
  const [action, setAction] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (actionFilter: string) => {
    setError(null);
    try {
      setLogs(await api.getOperationLogs(actionFilter || undefined));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, []);

  useEffect(() => {
    void load(action);
  }, [action, load]);

  const filteredLogs = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) return logs;
    return logs.filter((log) =>
      [
        log.name,
        log.username,
        log.target_name,
        log.detail,
        OPERATION_ACTION_LABELS[log.action],
        OPERATION_TARGET_LABELS[log.target_kind],
      ].some((field) => (field || "").toLowerCase().includes(keyword)),
    );
  }, [logs, searchQuery]);

  const pageCount = getPageCount(filteredLogs.length, DEFAULT_PAGE_SIZE);
  const currentPage = Math.min(page, pageCount);
  const paginatedLogs = paginateItems(filteredLogs, currentPage, DEFAULT_PAGE_SIZE);

  return (
    <div className="glass-panel tab-panel list-panel">
      <div className="filter-bar">
        <div className="search-input-wrapper">
          <Icons.Search />
          <input
            type="text"
            className="form-control"
            placeholder="搜索操作人、对象或说明..."
            value={searchQuery}
            onChange={(event) => { setSearchQuery(event.target.value); setPage(1); }}
            aria-label="搜索操作日志"
          />
        </div>
        <select
          className="form-control select-control filter-select filter-select-md"
          value={action}
          onChange={(event) => { setAction(event.target.value); setPage(1); }}
          aria-label="操作类型筛选"
        >
          <option value="">全部操作</option>
          {Object.entries(OPERATION_ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert" style={{ color: "var(--danger, #c0392b)" }}>加载操作日志失败：{error}</p>}
      {filteredLogs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icons.EmptyRegulations /></div>
          <p>没有找到符合条件的操作记录。</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="custom-table">
            <thead>
              <tr>
                <th style={{ width: "170px" }}>操作时间</th>
                <th style={{ width: "140px" }}>操作人</th>
                <th style={{ width: "100px" }}>操作</th>
                <th>对象</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {paginatedLogs.map((log) => (
                <tr key={log.id}>
                  <td className="col-nowrap" style={{ fontFamily: "var(--font-mono)", fontSize: "13px" }}>{log.created_at || "-"}</td>
                  <td className="col-nowrap">
                    <span className="table-cell-text" title={log.name && log.username ? `${log.name}<${log.username}>` : undefined}>
                      {log.name || log.username || "-"}
                    </span>
                  </td>
                  <td className="col-nowrap">
                    <span className={`status-badge ${log.action === "delete" ? "danger" : log.action === "upload" ? "success" : "info"}`}>
                      {OPERATION_ACTION_LABELS[log.action] || log.action}
                    </span>
                  </td>
                  <td>
                    <span className="table-cell-text" title={log.target_name || undefined}>
                      {OPERATION_TARGET_LABELS[log.target_kind] || log.target_kind}
                      {log.target_name ? `：${log.target_name}` : ""}
                    </span>
                  </td>
                  <td><span className="table-cell-text" title={log.detail || undefined}>{log.detail || "-"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filteredLogs.length > 0 && (
        <Pagination
          page={currentPage}
          pageCount={pageCount}
          pageSize={DEFAULT_PAGE_SIZE}
          totalItems={filteredLogs.length}
          itemLabel="操作记录"
          onPageChange={setPage}
        />
      )}
    </div>
  );
}