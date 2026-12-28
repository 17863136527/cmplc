// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { applyCertificateTypeChange, createCertificateForm, type CertificateFormState } from "../domain/certificateForm";
import type { CertificateType } from "../types";
import { CertificateFormModal } from "./CertificateFormModal";
import { CertificateTypeModal, type CertificateTypeFormState } from "./CertificateTypeModal";
import { ConfirmDialog, type ConfirmDialogState } from "./ConfirmDialog";
import { ToastViewport } from "./ToastViewport";

const certificateTypes: CertificateType[] = [
  { id: 1, name: "欧盟emark认证", kind: "emark", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 2, name: "ROPS OECD认证", kind: "rops", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 3, name: "整机COC文件", kind: "coc", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
];

beforeAll(() => {
  window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(0), 0);
});

afterEach(cleanup);

function CertificateFormHarness({ initialForm }: { initialForm: CertificateFormState }) {
  const [form, setForm] = useState(initialForm);
  return (
    <CertificateFormModal
      editingCertificate={null}
      form={form}
      certificateTypes={certificateTypes}
      categories={["整车认证", "零部件认证"]}
      platforms={[]}
      ropsKinds={["CODE 4", "CODE 6", "CODE 7"]}
      subordinateOptions={[]}
      wholeOptions={[]}
      pairableTireOptions={[]}
      isDragging={false}
      onSubmit={(event) => event.preventDefault()}
      onClose={() => undefined}
      onFormChange={setForm}
      onTypeChange={(typeId) =>
        setForm((current) => applyCertificateTypeChange(current, typeId, certificateTypes, new Date("2026-07-13")))
      }
      onSelectFile={() => undefined}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => undefined}
      onDrop={(event) => event.preventDefault()}
    />
  );
}

function CertificateTypeHarness() {
  const [form, setForm] = useState<CertificateTypeFormState>({
    name: "测试类型",
    default_validity_months: "60",
    is_perpetual: false,
    reminder_days: "90",
    annual_review_enabled: false,
    annual_review_interval_months: "12",
    annual_review_reminder_days: "90",
  });
  return <CertificateTypeModal isEditing form={form} onSubmit={(event) => event.preventDefault()} onClose={() => undefined} onFormChange={setForm} />;
}

describe("certificate form workflows", () => {
  it("supports FOPS as an emark component without showing ROPS detail fields", async () => {
    const user = userEvent.setup();
    render(
      <CertificateFormHarness
        initialForm={{
          ...createCertificateForm(),
          type_id: "1",
          category: "零部件证书",
        }}
      />,
    );

    const componentType = screen.getByDisplayValue("-- 选择零部件类型 --");
    await user.selectOptions(componentType, "落物保护结构(FOPS)");

    expect(screen.getByDisplayValue("落物保护结构(FOPS)")).toBeTruthy();
    expect(screen.queryByDisplayValue("-- 选择ROPS种类 --")).toBeNull();
    expect(screen.getByLabelText("归属整机 / 整车证书搜索")).toBeTruthy();
  });

  it("replaces legacy subordinate picker with unified emark quick link section on emark whole certificates", () => {
    render(
      <CertificateFormHarness
        initialForm={{
          ...createCertificateForm(),
          type_id: "1",
          category: "整机证书",
        }}
      />,
    );

    expect(screen.getByLabelText("输入零部件证书编号")).toBeTruthy();
    expect(screen.queryByLabelText("关联下属证书搜索")).toBeNull();
  });

  it("requires a ROPS kind and clears component-only values when the type changes", async () => {
    const user = userEvent.setup();
    render(
      <CertificateFormHarness
        initialForm={{
          ...createCertificateForm(),
          type_id: "1",
          category: "零部件证书",
          component_type: "落物保护结构(FOPS)",
        }}
      />,
    );

    await user.selectOptions(screen.getByDisplayValue("欧盟emark认证"), "2");
    const ropsKind = screen.getByDisplayValue("-- 选择ROPS种类 --") as HTMLSelectElement;
    expect(ropsKind.required).toBe(true);
    expect(screen.queryByDisplayValue("落物保护结构(FOPS)")).toBeNull();
    await user.selectOptions(ropsKind, "CODE 4");
    expect(screen.getByDisplayValue("CODE 4")).toBeTruthy();
  });

  it("switches from inherited annual review to fully custom rules", async () => {
    const user = userEvent.setup();
    render(<CertificateFormHarness initialForm={{ ...createCertificateForm(), type_id: "1" }} />);

    expect(screen.getByText("类型未启用年审")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "自定义" }));
    expect(screen.getByLabelText("年审策略").textContent).toContain("自定义");
    expect(screen.getByText("基准日期")).toBeTruthy();
    expect(screen.getByText("周期（月）")).toBeTruthy();
    expect(screen.getByText("提前提醒（天）")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "关闭" }));
    expect(screen.queryByText("基准日期")).toBeNull();
    expect(screen.getByText("不参与年审提醒")).toBeTruthy();
  });

  it("keeps type presets editable while toggling the default annual review", async () => {
    const user = userEvent.setup();
    render(<CertificateTypeHarness />);

    const toggle = screen.getByRole("switch", { name: "仅保留预设" }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByDisplayValue("12")).toBeTruthy();
    const ninetyDayInputs = screen.getAllByDisplayValue("90") as HTMLInputElement[];
    expect(ninetyDayInputs).toHaveLength(2);
    expect(ninetyDayInputs.some((input) => input.max === "365")).toBe(true);
    await user.click(toggle);
    expect(toggle.checked).toBe(true);
    expect(screen.getByText("已启用")).toBeTruthy();
  });
});

describe("confirmation and error feedback", () => {
  it("blocks a dangerous action until the verification text matches", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const state: ConfirmDialogState = {
      title: "恢复出厂并清空数据",
      description: "这会覆盖当前数据。",
      confirmLabel: "恢复出厂",
      tone: "danger",
      verificationText: "恢复出厂",
      onConfirm,
    };
    render(<ConfirmDialog state={state} busy={false} onClose={() => undefined} />);

    const confirmButton = screen.getByRole("button", { name: "恢复出厂" }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);
    await user.type(screen.getByLabelText("请输入“恢复出厂”继续"), "恢复出厂");
    expect(confirmButton.disabled).toBe(false);
    await user.click(confirmButton);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renders import failures as alerts and allows explicit dismissal", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <ToastViewport
        messages={[{ id: 7, kind: "error", title: "增量导入失败", detail: "数据已回滚" }]}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("数据已回滚");
    await user.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(onDismiss).toHaveBeenCalledWith(7);
  });

  it("hides category field when selecting 整机COC文件 and restores it when switching back", async () => {
    const user = userEvent.setup();
    render(<CertificateFormHarness initialForm={{ ...createCertificateForm(), type_id: "1", category: "整机证书" }} />);

    expect(screen.getByLabelText(/整理分类/)).toBeTruthy();
    await user.selectOptions(screen.getByDisplayValue("欧盟emark认证"), "3");
    expect(screen.queryByLabelText(/整理分类/)).toBeNull();
    expect(screen.getByText(/关联下属证书/)).toBeTruthy();

    await user.selectOptions(screen.getByDisplayValue("整机COC文件"), "2");
    const restoredCategory = screen.getByLabelText(/整理分类/) as HTMLSelectElement;
    expect(restoredCategory.value).toBe("整车认证");
    expect(screen.getByLabelText("关联下属证书")).toBeTruthy();
    expect(screen.getByLabelText("输入零部件证书编号")).toBeTruthy();
  });

  it("allows tire ply rating to be blank while keeping tire code required on new emark tire certificates", async () => {
    const user = userEvent.setup();
    render(
      <CertificateFormHarness
        initialForm={{
          ...createCertificateForm(),
          type_id: "1",
          category: "零部件证书",
        }}
      />,
    );

    await user.selectOptions(screen.getByDisplayValue("-- 选择零部件类型 --"), "轮胎");
    const tireCodeInput = screen.getByPlaceholderText("例如: 6.00-12") as HTMLInputElement;
    const tirePlyInput = screen.getByPlaceholderText("例如: 8PR（可留空）") as HTMLInputElement;
    expect(tireCodeInput.required).toBe(true);
    expect(tirePlyInput.required).toBe(false);
  });
});
