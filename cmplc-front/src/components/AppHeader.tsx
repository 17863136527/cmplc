import { useEffect, useRef, useState } from "react";
import type { AppTab } from "../constants";
import { useAuth } from "../auth";
import { redirectToLogin } from "../api";
import { clearAuthCookie } from "../devLogin";
import { Icons } from "../icons";
import "./AppHeader.css";

type PageToolbarProps = {
  activeTab: AppTab;
  isSelectionMode: boolean;
  canExportCertificateLedger: boolean;
  errorMessage: string | null;
  onEnterPackageExportMode: () => void;
  onEnterBatchDeleteMode: () => void;
  onExportCertificateLedger: () => void;
  onNewCertificate: () => void;
  onNewRegulation: () => void;
  onNewCertificateType: () => void;
  onRetry: () => void;
};

const tabTitles: Record<AppTab, string> = {
  dashboard: "控制台概览",
  regulations: "法规原文收录",
  certificates: "证书分类整理",
  settings: "系统类型与配置",
  "operation-logs": "操作日志",
};

export function AppHeader() {
  const { name, username, department, canEdit } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const displayName = name || username || "用户";
  const subtitle = department || (canEdit ? "可编辑" : "只读");

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const logout = () => {
    clearAuthCookie();
    redirectToLogin();
  };

  return (
    <header className="app-header">
      <div className="header-brand">
        <img className="header-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="LOVOL" />
        <span className="header-divider" />
        <div className="header-title-block">
          <span className="header-title">农机认证与法规管理系统</span>
          <span className="header-title-en">AGRI COMPLIANCE</span>
        </div>
      </div>
      <div className="header-user" ref={menuRef}>
        <button
          type="button"
          className="header-user-trigger"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((current) => !current)}
        >
          <span className="header-avatar">{displayName.slice(0, 1)}</span>
          <span className="header-user-info">
            <span className="header-user-name">
              {displayName}
              <span className={open ? "header-user-caret is-open" : "header-user-caret"}>
                <Icons.ChevronDown />
              </span>
            </span>
            <span className="header-user-dept">{subtitle}</span>
          </span>
        </button>
        {open && (
          <div className="header-user-menu" role="menu">
            <button type="button" role="menuitem" onClick={logout}>退出登录</button>
          </div>
        )}
      </div>
    </header>
  );
}

export function PageToolbar({
  activeTab,
  isSelectionMode,
  canExportCertificateLedger,
  errorMessage,
  onEnterPackageExportMode,
  onEnterBatchDeleteMode,
  onExportCertificateLedger,
  onNewCertificate,
  onNewRegulation,
  onNewCertificateType,
  onRetry,
}: PageToolbarProps) {
  const { canEdit } = useAuth();
  return (
    <div className="top-bar">
      <div className="page-title"><h1>{tabTitles[activeTab]}</h1></div>
      <div className="top-bar-actions">
        {activeTab === "regulations" && (
          <>
            {!isSelectionMode && (
              <button className="btn btn-secondary" onClick={onEnterPackageExportMode}>
                <Icons.Export /> 选择导出
              </button>
            )}
            {!isSelectionMode && canEdit && (
              <button className="btn btn-danger-plain" onClick={onEnterBatchDeleteMode}>
                <Icons.Trash /> 批量删除
              </button>
            )}
            {canEdit && (
              <button className="btn btn-primary" onClick={onNewRegulation}>
                <Icons.Plus /> 收录新法规
              </button>
            )}
          </>
        )}
        {activeTab === "certificates" && (
          <>
            {!isSelectionMode && (
              <button className="btn btn-secondary" onClick={onEnterPackageExportMode}>
                <Icons.Export /> 选择导出
              </button>
            )}
            {!isSelectionMode && canEdit && (
              <button className="btn btn-danger-plain" onClick={onEnterBatchDeleteMode}>
                <Icons.Trash /> 批量删除
              </button>
            )}
            <button className="btn btn-secondary" onClick={onExportCertificateLedger} disabled={!canExportCertificateLedger}>
              <Icons.Export /> 导出台账
            </button>
            {canEdit && (
              <button className="btn btn-primary" onClick={onNewCertificate}>
                <Icons.Plus /> 添加新证书
              </button>
            )}
          </>
        )}
        {activeTab === "settings" && canEdit && (
          <button className="btn btn-primary" onClick={onNewCertificateType}>
            <Icons.Plus /> 新增证书类型
          </button>
        )}
        {errorMessage && (
          <button type="button" className="status-badge danger error-retry" onClick={onRetry}>
            {errorMessage} (点击重试)
          </button>
        )}
      </div>
    </div>
  );
}
