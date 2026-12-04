import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { OPERATION_ACTION_LABELS, OPERATION_TARGET_LABELS } from "../constants";
import type { OperationLog } from "../types";

export function OperationLogSection() {
  const [logs, setLogs] = useState<OperationLog[]>([]);
  const [action, setAction] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (actionFilter: string) => {
    setLoading(true);
    setError(null);
    try {
      setLogs(await api.getOperationLogs(actionFilter || undefined));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(action);
  }, [action, load]);

  return (
    <div className="settings-section">
      <div className="settings-section-title">
        <span>操作日志</span>
        <button className="btn btn-secondary btn-sm" onClick={() => void load(action)} disabled={loading}>
          刷新
        </button>
      </div>
      <p className="settings-description">
        记录证书与法规文本的上传、删除、下载与在线预览操作人及操作时间，仅显示最近 200 条。
      </p>
      <div className="filter-bar" style={{ marginBottom: "12px" }}>
        <select
          className="form-control select-control filter-select filter-select-md"
          value={action}
          onChange={(event) => setAction(event.target.value)}
          aria-label="操作类型筛选"
        >
          <option value="">全部操作</option>
          {Object.entries(OPERATION_ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert" style={{ color: "var(--danger, #c0392b)" }}>加载操作日志失败：{error}</p>}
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
            {logs.map((log) => (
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
            {!loading && logs.length === 0 && (
              <tr><td colSpan={5} style={{ color: "var(--text-muted)", textAlign: "center" }}>暂无操作记录。</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}