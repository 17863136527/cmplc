import type { AppTab } from "../constants";
import { APP_VERSION } from "../appMetadata";
import { Icons } from "../icons";

type AppSidebarProps = {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
};

const navigation: Array<{ tab: AppTab; label: string; Icon: typeof Icons.Dashboard }> = [
  { tab: "dashboard", label: "控制台概览", Icon: Icons.Dashboard },
  { tab: "regulations", label: "法规原文收录", Icon: Icons.Regulation },
  { tab: "certificates", label: "证书分类整理", Icon: Icons.Certificate },
  { tab: "settings", label: "类型与配置", Icon: Icons.Settings },
  { tab: "operation-logs", label: "操作日志", Icon: Icons.OperationLog },
];

export function AppSidebar({ activeTab, onChangeTab }: AppSidebarProps) {
  return (
    <aside className="sidebar">
      <nav className="nav-links">
        {navigation.map(({ tab, label, Icon }) => (
          <button
            key={tab}
            className={`nav-item ${activeTab === tab ? "active" : ""}`}
            onClick={() => onChangeTab(tab)}
            aria-current={activeTab === tab ? "page" : undefined}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="nav-footer">
        <p>AgriCompliance v{APP_VERSION}</p>
      </div>
    </aside>
  );
}
