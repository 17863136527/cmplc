// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { CertificateRelationPicker } from "./CertificateRelationPicker";
import type { Certificate } from "../types";

afterEach(cleanup);

const certificate = (id: number, name: string, platform: string): Certificate => ({
  id, name, platform, number: `CERT-${id}`, type_id: 1, category: "零部件证书",
  issue_date: null, expiry_date: null, annual_review_policy: "inherit",
  annual_review_anchor_date: null, annual_review_interval_months: null,
  annual_review_reminder_days: null, file_path: null, file_name: null, notes: null,
});

function Harness() {
  const [selectedIds, setSelectedIds] = useState<number[]>([1]);
  return <CertificateRelationPicker label="关联下属证书" options={[
    certificate(1, "座椅", "P1000"), certificate(2, "灯具", "P2000、P3000"), certificate(3, "玻璃", "P1000"),
  ]} selectedIds={selectedIds} platforms={["P1000", "P2000"]} onChange={setSelectedIds} />;
}

it("keeps selections visible through search and platform filters, including multi-platform matches", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const selected = () => screen.getByRole("checkbox", { name: /座椅/ }) as HTMLInputElement;
  await user.selectOptions(screen.getByLabelText("关联下属证书平台"), "P2000");
  expect(selected().checked).toBe(true);
  expect(screen.queryByText("玻璃")).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: /灯具/ }));
  await user.type(screen.getByLabelText("关联下属证书搜索"), "CERT-3");
  expect(selected().checked).toBe(true);
  expect((screen.getByRole("checkbox", { name: /灯具/ }) as HTMLInputElement).checked).toBe(true);
  await user.selectOptions(screen.getByLabelText("关联下属证书平台"), "");
  expect(screen.getByText("玻璃")).toBeTruthy();
  await user.clear(screen.getByLabelText("关联下属证书搜索"));
  expect(selected().checked).toBe(true);
  expect(screen.getByText("关联下属证书（已选 2）")).toBeTruthy();
});
