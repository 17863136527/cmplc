// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OperationLogSection } from "./OperationLogSection";
import { api } from "../api";
import type { OperationLog } from "../types";

afterEach(cleanup);

const sampleLogs: OperationLog[] = [
  {
    id: 2, user_id: "u1", username: "dev_admin", name: "开发管理员", action: "download",
    target_kind: "certificate", target_id: 1, target_name: "scan.pdf", detail: "scan.pdf",
    created_at: "2026-12-04 10:00:00",
  },
  {
    id: 1, user_id: "u1", username: "dev_admin", name: "开发管理员", action: "upload",
    target_kind: "certificate", target_id: 1, target_name: "E1*168*00", detail: "新建证书录入",
    created_at: "2026-12-04 09:00:00",
  },
];

describe("OperationLogSection", () => {
  it("lists operator, action and time", async () => {
    const fetchLogs = vi.spyOn(api, "getOperationLogs").mockResolvedValue(sampleLogs);
    render(<OperationLogSection />);
    await screen.findByText("2026-12-04 10:00:00");
    expect(screen.getAllByText("开发管理员").length).toBe(2);
    expect(screen.getAllByText("下载").length).toBe(2);
    expect(screen.getAllByText("上传").length).toBe(2);
    expect(fetchLogs).toHaveBeenCalledWith(undefined);
  });

  it("refetches with action filter", async () => {
    const fetchLogs = vi.spyOn(api, "getOperationLogs").mockResolvedValue(sampleLogs);
    render(<OperationLogSection />);
    await screen.findByText("2026-12-04 10:00:00");
    fireEvent.change(screen.getByLabelText("操作类型筛选"), { target: { value: "download" } });
    await waitFor(() => expect(fetchLogs).toHaveBeenCalledWith("download"));
  });

  it("filters rows with fuzzy search", async () => {
    vi.spyOn(api, "getOperationLogs").mockResolvedValue(sampleLogs);
    render(<OperationLogSection />);
    await screen.findByText("新建证书录入");
    fireEvent.change(screen.getByLabelText("搜索操作日志"), { target: { value: "scan" } });
    await waitFor(() => expect(screen.queryByText("新建证书录入")).toBeNull());
    expect(screen.getByText("scan.pdf")).toBeTruthy();
  });

  it("paginates with the shared pagination bar", async () => {
    const manyLogs: OperationLog[] = Array.from({ length: 101 }, (_, index) => ({
      id: index + 1, user_id: "u1", username: "dev_admin", name: "开发管理员", action: "upload",
      target_kind: "certificate", target_id: index + 1, target_name: `证书${index + 1}`,
      detail: null, created_at: "2026-12-04 09:00:00",
    }));
    vi.spyOn(api, "getOperationLogs").mockResolvedValue(manyLogs);
    render(<OperationLogSection />);
    await screen.findByLabelText("操作记录分页");
    expect(document.querySelector(".pagination-summary")?.textContent).toBe("共 101 条操作记录，当前显示 1-100");
    fireEvent.click(screen.getByLabelText("下一页"));
    await waitFor(() =>
      expect(document.querySelector(".pagination-summary")?.textContent).toBe("共 101 条操作记录，当前显示 101-101"),
    );
  });
});