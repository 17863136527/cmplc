// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { APP_VERSION } from "../appMetadata";
import { AppHeader, PageToolbar } from "./AppHeader";
import { AppSidebar } from "./AppSidebar";

afterEach(cleanup);

const defaultHeaderProps = {
  isSelectionMode: false,
  canExportCertificateLedger: false,
  errorMessage: null,
  onEnterPackageExportMode: vi.fn(),
  onEnterBatchDeleteMode: vi.fn(),
  onExportCertificateLedger: vi.fn(),
  onNewCertificate: vi.fn(),
  onNewRegulation: vi.fn(),
  onNewCertificateType: vi.fn(),
  onRetry: vi.fn(),
};

describe("application shell", () => {
  it("renders regulation actions and dispatches their commands", async () => {
    const user = userEvent.setup();
    const onEnterPackageExportMode = vi.fn();
    const onNewRegulation = vi.fn();
    render(
      <PageToolbar
        {...defaultHeaderProps}
        activeTab="regulations"
        onEnterPackageExportMode={onEnterPackageExportMode}
        onNewRegulation={onNewRegulation}
      />,
    );

    expect(screen.getByRole("heading", { name: "法规原文收录" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "选择导出" }));
    await user.click(screen.getByRole("button", { name: "收录新法规" }));
    expect(onEnterPackageExportMode).toHaveBeenCalledTimes(1);
    expect(onNewRegulation).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "导出台账" })).toBeNull();
  });

  it("disables an empty ledger export and exposes retry feedback", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <PageToolbar
        {...defaultHeaderProps}
        activeTab="certificates"
        errorMessage="数据加载失败"
        onRetry={onRetry}
      />,
    );

    expect((screen.getByRole("button", { name: "导出台账" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "数据加载失败 (点击重试)" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("opens logout from the user block", async () => {
    const user = userEvent.setup();
    render(<AppHeader />);
    expect(screen.getByText("农机认证与法规管理系统")).toBeTruthy();
    expect(screen.getByAltText("LOVOL")).toBeTruthy();
    const userButton = screen.getByRole("button", { name: /用户/ });
    expect(userButton.querySelector(".header-user-caret svg")).toBeTruthy();
    await user.click(userButton);
    expect(userButton.querySelector(".header-user-caret")?.classList.contains("is-open")).toBe(true);
    expect(screen.getByRole("menuitem", { name: "退出登录" })).toBeTruthy();
  });

  it("renders the package version and changes navigation tabs", async () => {
    const user = userEvent.setup();
    const onChangeTab = vi.fn();
    render(<AppSidebar activeTab="dashboard" onChangeTab={onChangeTab} />);

    expect(screen.getByText(`AgriCompliance v${APP_VERSION}`)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "类型与配置" }));
    expect(onChangeTab).toHaveBeenCalledWith("settings");
  });
});
