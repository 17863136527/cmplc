// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { EmarkNumberLinkInput } from "./EmarkNumberLinkInput";
import type { PendingPlaceholderItem } from "../domain/placeholderLinks";
import type { Certificate } from "../types";

const makeCert = (overrides: Partial<Certificate>): Certificate => ({
  id: 1,
  name: "测试",
  number: "E24-1",
  type_id: 2,
  type_name: "欧盟emark认证",
  type_kind: "emark",
  category: "零部件证书",
  issue_date: null,
  expiry_date: null,
  annual_review_policy: "inherit",
  annual_review_anchor_date: null,
  annual_review_interval_months: null,
  annual_review_reminder_days: null,
  file_path: null,
  file_name: null,
  notes: null,
  ...overrides,
});

function Harness({ certs }: { certs: Certificate[] }) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [pending, setPending] = useState<PendingPlaceholderItem[]>([]);
  return (
    <div>
      <div data-testid="selected-ids">{selectedIds.join(",")}</div>
      <EmarkNumberLinkInput
        allCertificates={certs}
        selectedIds={selectedIds}
        pendingPlaceholders={pending}
        onApplyBatch={(ids, nextPending) => {
          setSelectedIds(ids);
          setPending(nextPending);
        }}
        onUpdatePlaceholderType={(key, componentType) =>
          setPending((prev) => prev.map((item) => (item.key === key ? { ...item, component_type: componentType } : item)))
        }
        onRemovePlaceholder={(key) => setPending((prev) => prev.filter((item) => item.key !== key))}
        onBindSimilarExisting={(key, id) => {
          setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
          setPending((prev) => prev.filter((item) => item.key !== key));
        }}
        onClearPlaceholders={() => setPending([])}
      />
    </div>
  );
}

describe("EmarkNumberLinkInput", () => {
  afterEach(cleanup);

  it("auto-links existing numbers, queues new placeholders, and allows 1-click rebinding similar numbers", async () => {
    const user = userEvent.setup();
    const certs = [
      makeCert({ id: 11, name: "前照灯", number: "e24*76*01" }),
      makeCert({ id: 12, name: "玻璃原件", number: "e24-43-01" }),
      makeCert({ id: 13, name: "某整机", number: "e24*167*99", category: "整机证书" }),
    ];

    render(<Harness certs={certs} />);
    const input = screen.getByLabelText("输入零部件证书编号");
    await user.type(input, "e24*76*01, e24/43/01, e24*167*99, e24*NEW*01");
    await user.click(screen.getByRole("button", { name: "识别并加入" }));

    expect(screen.getByTestId("selected-ids").textContent).toBe("11");
    expect(screen.getByText(/已自动关联 1 条已有证书/)).toBeTruthy();
    expect(screen.getByText(/已加入 2 条待创建占位/)).toBeTruthy();
    expect(screen.getByText(/已跳过 1 条整机\/自身编号/)).toBeTruthy();

    // Select optional component_type on brand new placeholder
    await user.selectOptions(screen.getByLabelText("占位证书 e24*NEW*01 的零部件类型"), "轮胎");
    expect((screen.getByLabelText("占位证书 e24*NEW*01 的零部件类型") as HTMLSelectElement).value).toBe("轮胎");

    // 1-click bind similar candidate removes placeholder row and adds id 12
    await user.click(screen.getByRole("button", { name: /改绑已有：e24-43-01/ }));
    expect(screen.getByTestId("selected-ids").textContent).toBe("11,12");
    expect(screen.queryByText("e24/43/01")).toBeNull();
  });
});
