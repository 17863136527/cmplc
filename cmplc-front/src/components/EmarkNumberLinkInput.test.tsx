// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
        onUnlinkSelected={(id) => setSelectedIds((prev) => prev.filter((item) => item !== id))}
        onClearSelected={() => setSelectedIds([])}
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

  it("shows live fuzzy dropdown for E/e-mark version matching, links selection, and allows unlinking", async () => {
    const user = userEvent.setup();
    const certs = [
      makeCert({ id: 11, name: "前照灯", number: "e24*76/2014*3301*01", component_type: "灯具", platform: "P7000", manufacturer: "雷沃" }),
      makeCert({ id: 12, name: "前挡风玻璃", number: "E4*43R01/06*1234*01", component_type: "玻璃", platform: "P7000" }),
    ];

    render(<Harness certs={certs} />);
    const input = screen.getByLabelText("输入零部件证书编号");
    await user.type(input, "e24*76/2014*3301*02");

    // Live dropdown appears with version diff match and metadata
    const listbox = screen.getByRole("listbox", { name: "匹配证书候选" });
    expect(listbox.textContent).toContain("前照灯");
    expect(listbox.textContent).toContain("同证不同版本 (*02 ↔ *01)");
    expect(listbox.textContent).toContain("雷沃");

    // Clicking option links immediately and displays in linked list
    await user.click(screen.getByRole("option", { name: /前照灯/ }));
    expect(screen.getByTestId("selected-ids").textContent).toBe("11");
    expect(screen.getByText("已关联零部件证书（1）")).toBeTruthy();

    // Unlink works directly from the unified section
    await user.click(screen.getByRole("button", { name: "取消关联证书 前照灯" }));
    expect(screen.getByTestId("selected-ids").textContent).toBe("");
  });

  it("extracts pasted whole-machine table, auto-infers component type, and allows 1-click rebinding version matches", async () => {
    const user = userEvent.setup();
    const certs = [
      makeCert({ id: 11, name: "前照灯", number: "e24*76/2014*3301*01" }),
      makeCert({ id: 12, name: "前风挡玻璃", number: "E4*43R01/06*1234*01" }),
      makeCert({ id: 13, name: "某整机", number: "e24*167/2013*00099*00", category: "整机证书" }),
    ];

    render(<Harness certs={certs} />);
    const input = screen.getByLabelText("输入零部件证书编号");
    await user.click(input);
    await user.paste([
      "1\t前照灯\te24*76/2014*3301*01",
      "2\t玻璃\tE4*43R01/08*1234*02",
      "3\t整机\te24*167/2013*00099*00",
      "4\t农用轮胎\tE4*106R00/18*00999*00",
    ].join("\n"));

    expect(screen.getByText(/已从粘贴内容识别出/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "识别并加入" }));

    expect(screen.getByTestId("selected-ids").textContent).toBe("11");
    expect(screen.getByText(/已自动关联 1 条已有证书/)).toBeTruthy();
    expect(screen.getByText(/已加入 2 条待创建占位/)).toBeTruthy();
    expect(screen.getByText(/已跳过 1 条整机\/自身编号/)).toBeTruthy();

    // Component type auto-inferred from pasted table row
    expect((screen.getByLabelText("占位证书 E4*106R00/18*00999*00 的零部件类型") as HTMLSelectElement).value).toBe("轮胎");

    // 1-click bind version-matched glass certificate
    await user.click(screen.getByRole("button", { name: /改绑已有：E4\*43R01\/06\*1234\*01/ }));
    expect(screen.getByTestId("selected-ids").textContent).toBe("11,12");
    expect(screen.queryByText("E4*43R01/08*1234*02")).toBeNull();
  });

  it("ignores Enter while IME composition is active", async () => {
    const user = userEvent.setup();
    render(<Harness certs={[makeCert({ id: 11, name: "前照灯", number: "e24*76/2014*3301*01", component_type: "灯具" })]} />);
    const input = screen.getByLabelText("输入零部件证书编号") as HTMLTextAreaElement;
    await user.type(input, "qian");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true, keyCode: 229 });
    expect(input.value).toBe("qian");
    expect(screen.getByTestId("selected-ids").textContent).toBe("");
  });

  it("filters browsable subordinate certificates immediately by platform without typing and toggles selection", async () => {
    const user = userEvent.setup();
    const certs = [
      makeCert({ id: 21, name: "洋马发动机证书", number: "e13-2016-1628-01", platform: "发动机", manufacturer: "洋马" }),
      makeCert({ id: 22, name: "前照灯证书", number: "E4-112R-01", platform: "灯具平台", manufacturer: "雷沃" }),
    ];

    render(<Harness certs={certs} />);
    const platformSelect = screen.getByLabelText("限定识别平台");
    await user.selectOptions(platformSelect, "发动机");

    const browseList = screen.getByRole("group", { name: "可选下属证书列表" });
    expect(browseList.textContent).toContain("洋马发动机证书");
    expect(browseList.textContent).not.toContain("前照灯证书");

    const checkbox = screen.getByRole("checkbox", { name: /洋马发动机证书/ }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    await user.click(checkbox);
    expect(screen.getByTestId("selected-ids").textContent).toBe("21");
    expect(checkbox.checked).toBe(true);

    await user.click(checkbox);
    expect(screen.getByTestId("selected-ids").textContent).toBe("");
  });
});
