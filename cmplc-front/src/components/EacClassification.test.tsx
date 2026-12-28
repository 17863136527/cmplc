// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { CertificateFormModal } from "./CertificateFormModal";
import { applyCertificateTypeChange, createCertificateForm, toCertificatePayload, type CertificateFormState } from "../domain/certificateForm";
import { isWholeCertificate } from "../domain/certificates";
import type { Certificate, CertificateType } from "../types";

const eac: CertificateType = {
  id: 1, name: "俄罗斯CU认证", kind: "eac", default_validity_months: 60, reminder_days: 90,
  annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90,
};
const types = [
  eac, { ...eac, id: 2, name: "欧盟emark认证", kind: "emark" },
  { ...eac, id: 3, name: "欧洲CE认证", kind: "" },
];

function Harness({ initial = { ...createCertificateForm(), type_id: "1", category: "", certificate_role: "" }, editing = null }: {
  initial?: CertificateFormState; editing?: Certificate | null;
}) {
  const [form, setForm] = useState(initial);
  return <CertificateFormModal
    editingCertificate={editing} form={form} certificateTypes={types} eacCategoryTags={["安全认证", "排放认证"]}
    categories={["整车认证", "零部件认证"]} platforms={[]} ropsKinds={[]}
    subordinateOptions={[]} wholeOptions={[]} pairableTireOptions={[]} isDragging={false}
    onSubmit={(event) => event.preventDefault()} onClose={() => undefined} onFormChange={setForm}
    onTypeChange={(id) => setForm((current) => applyCertificateTypeChange(current, id, types, new Date(), Boolean(editing)))}
    onSelectFile={() => undefined} onDragOver={() => undefined} onDragLeave={() => undefined} onDrop={() => undefined}
  />;
}

afterEach(cleanup);

describe("business type and EAC classification", () => {
  it("requires business type on create and keeps legacy edits empty", () => {
    const { unmount } = render(<Harness />);
    expect((screen.getByLabelText(/业务类型/) as HTMLSelectElement).required).toBe(true);
    expect((screen.getByLabelText(/业务类型/) as HTMLSelectElement).value).toBe("");
    unmount();
    const legacy = { ...toCertificatePayload({ ...createCertificateForm(), type_id: "1" }, null, null), id: 7, type_kind: "eac" };
    render(<Harness initial={createCertificateForm(legacy)} editing={legacy} />);
    expect((screen.getByLabelText(/业务类型/) as HTMLSelectElement).required).toBe(false);
    expect((screen.getByLabelText(/业务类型/) as HTMLSelectElement).value).toBe("");
  });

  it("accepts custom categories and preserves role when the label changes", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const category = screen.getByLabelText(/整理分类/) as HTMLInputElement;
    expect(category.tagName).toBe("INPUT");
    expect(document.querySelectorAll("datalist option")).toHaveLength(2);
    await user.selectOptions(screen.getByLabelText(/证书层级/), "whole");
    await user.type(category, "  自定义功能  ");
    await user.tab();
    expect(category.value).toBe("自定义功能");
    expect(screen.getByLabelText("关联下属证书")).toBeTruthy();
    expect(screen.getByLabelText("输入零部件证书编号")).toBeTruthy();
    await user.clear(category);
    await user.type(category, "整车认证");
    await user.selectOptions(screen.getByLabelText(/证书层级/), "component");
    expect(screen.getByLabelText("归属整机 / 整车证书搜索")).toBeTruthy();
    expect(category.value).toBe("整车认证");
  });

  it("lets imported EAC records keep a historical empty category", () => {
    const legacy: Certificate = {
      ...toCertificatePayload({ ...createCertificateForm(), type_id: "1", category: "" }, null, null),
      id: 8, type_kind: "eac", certificate_role: "component",
    };
    render(<Harness initial={createCertificateForm(legacy)} editing={legacy} />);
    const category = screen.getByLabelText(/整理分类/) as HTMLInputElement;
    expect(category.value).toBe("");
    expect(category.required).toBe(false);
  });

  it("keeps other type category selects and resets new EAC input on type changes", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const typeSelect = screen.getByDisplayValue("俄罗斯CU认证");
    await user.selectOptions(typeSelect, "2");
    expect(screen.queryByLabelText(/证书层级/)).toBeNull();
    expect(screen.getByLabelText(/整理分类/).tagName).toBe("SELECT");
    expect((screen.getByLabelText(/整理分类/) as HTMLSelectElement).value).toBe("零部件证书");
    await user.selectOptions(typeSelect, "3");
    expect((screen.getByLabelText(/整理分类/) as HTMLSelectElement).value).toBe("整车认证");
    await user.selectOptions(typeSelect, "1");
    expect((screen.getByLabelText(/整理分类/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/证书层级/) as HTMLSelectElement).value).toBe("");
  });

  it("recognizes renamed EAC and uses independent roles only for EAC", () => {
    const form = { ...createCertificateForm(), category: "整车认证", certificate_role: "component" as const };
    expect(isWholeCertificate(form, { ...eac, name: "改名后" })).toBe(false);
    expect(isWholeCertificate(form, types[2])).toBe(true);
    const legacy = { ...toCertificatePayload(form, null, null), certificate_role: null, type_kind: "eac" };
    expect(createCertificateForm(legacy).certificate_role).toBe("whole");
  });
});
