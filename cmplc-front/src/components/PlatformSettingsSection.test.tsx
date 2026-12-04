// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlatformSettingsSection } from "./PlatformSettingsSection";
import type { PlatformItem } from "../types";

afterEach(cleanup);

const samplePlatforms: PlatformItem[] = [
  { id: 1, name: "M6000", sort_order: 0, certificate_count: 2 },
  { id: 2, name: "M7000", sort_order: 1, certificate_count: 0 },
  { id: 3, name: "F3000", sort_order: 2, certificate_count: 0 },
];

describe("PlatformSettingsSection", () => {
  it("protects platforms with certificates from deletion and allows deleting unused ones", () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    const onDelete = vi.fn();

    render(
      <PlatformSettingsSection
        platforms={samplePlatforms}
        canEdit={true}
        onAddPlatform={onAdd}
        onDeletePlatform={onDelete}
      />,
    );

    const lockedBtn = screen.getByRole("button", { name: /平台 M6000 已关联 2 张证书，禁止删除/ }) as HTMLButtonElement;
    expect(lockedBtn.disabled).toBe(true);

    const deleteBtn = screen.getByRole("button", { name: "删除平台 M7000" }) as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(false);
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledWith(samplePlatforms[1]);
  });

  it("validates new platform names and submits valid platforms", async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    render(
      <PlatformSettingsSection
        platforms={samplePlatforms}
        canEdit={true}
        onAddPlatform={onAdd}
        onDeletePlatform={vi.fn()}
      />,
    );

    const input = screen.getByLabelText("新增平台名称") as HTMLInputElement;
    const submit = screen.getByRole("button", { name: /添加平台/ });

    fireEvent.change(input, { target: { value: "M6000及以上" } });
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toContain("已更名为“M6000”");
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "A、B" } });
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toContain("不能包含顿号或逗号");
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "M7000" } });
    fireEvent.click(submit);
    expect(screen.getByRole("alert").textContent).toContain("已存在");
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: " E9000 " } });
    fireEvent.click(submit);
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("E9000"));
    expect(input.value).toBe("");
  });

  it("hides mutation controls for read-only users", () => {
    render(
      <PlatformSettingsSection
        platforms={samplePlatforms}
        canEdit={false}
        onAddPlatform={vi.fn()}
        onDeletePlatform={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText("新增平台名称")).toBeNull();
    expect(screen.queryByRole("button", { name: /删除平台/ })).toBeNull();
  });
});
