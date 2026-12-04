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
});