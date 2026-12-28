// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCertificateForm, toCertificatePayload } from "../domain/certificateForm";
import { CertificateBundleExport } from "./CertificateBundleExport";

const certificate = { ...toCertificatePayload({ ...createCertificateForm(), name: "Whole", number: "W", type_id: "1" }, null, "objects/whole.pdf"), id: 1 };
const components = [
  { ...certificate, id: 2, name: "Lamp", number: "C1" },
  { ...certificate, id: 3, name: "Glass", number: "C2", file_path: null, attachments: [] },
];
afterEach(cleanup);

describe("assembly export selection", () => {
  it("defaults to files plus list and shows assembly totals", () => {
    const onExport = vi.fn();
    render(<CertificateBundleExport certificate={certificate} components={components} busy={false} onExport={onExport} />);
    expect(screen.getByText("整机总证书 1 份 · 关联零部件分项证书 2 份")).toBeTruthy();
    expect((screen.getByRole("radio", { name: /证书文件/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/已登记附件 2\/3 份/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "导出整套归档包" }));
    expect(onExport).toHaveBeenCalledWith(certificate, "files");
  });

  it("switches to list-only export with the selected mode", () => {
    const onExport = vi.fn();
    render(<CertificateBundleExport certificate={certificate} components={components} busy={false} onExport={onExport} />);
    fireEvent.click(screen.getByRole("radio", { name: /纯清单/ }));
    expect((screen.getByRole("radio", { name: /纯清单/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "导出纯清单" }));
    expect(onExport).toHaveBeenCalledWith(certificate, "list");
  });

  it("disables mode choices and download while an export is running", () => {
    render(<CertificateBundleExport certificate={certificate} components={[]} busy onExport={vi.fn()} />);
    expect((screen.getByRole("button", { name: "正在导出…" }) as HTMLButtonElement).disabled).toBe(true);
    const group = screen.getByRole("group", { name: "导出内容" }) as HTMLFieldSetElement;
    expect(group.disabled).toBe(true);
  });
});
