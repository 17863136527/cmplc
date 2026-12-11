// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ROPS_KIND_OPTIONS } from "../constants";
import type { CertificateType } from "../types";
import { CertificatesView, type CertificateListItem } from "./CertificatesView";
import { createCertificateForm, toCertificatePayload } from "../domain/certificateForm";
import { getAnnualReviewStatus } from "../domain/annualReview";

const certificateTypes: CertificateType[] = [
  { id: 1, name: "欧盟emark认证", kind: "emark", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 2, name: "ROPS OECD认证", kind: "rops", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
  { id: 3, name: "其他证书", kind: "", default_validity_months: null, reminder_days: 90, annual_review_enabled: false, annual_review_interval_months: 12, annual_review_reminder_days: 90 },
];

type FilterState = {
  searchQuery: string;
  selectedType: string;
  selectedEmarkCategory: string;
  selectedComponentType: string;
  selectedComponentDetail: string;
  selectedRopsKind: string;
  selectedPlatform: string;
  annualReviewFocus: boolean;
};

const initialFilterState: FilterState = {
  searchQuery: "",
  selectedType: "",
  selectedEmarkCategory: "",
  selectedComponentType: "",
  selectedComponentDetail: "",
  selectedRopsKind: "",
  selectedPlatform: "",
  annualReviewFocus: false,
};

const staticProps = {
  certificateTypes,
  platforms: ["P1000", "P2000"],
  isSelectionMode: false,
  selectionMode: "export" as const,
  selectedTotal: 0,
  selectedCertificateIds: [],
  selectedRegulationIds: [],
  allVisibleCertificatesSelected: false,
  filteredCertificates: [],
  page: 1,
  pageCount: 0,
  pageSize: 20,
  totalCertificates: 0,
  draggedCertIndex: null,
  dragOverCertIndex: null,
  onToggleVisibleCertificates: vi.fn(),
  onExportSelectionPackage: vi.fn(),
  onClearPackageSelection: vi.fn(),
  onExitPackageExportMode: vi.fn(),
  onToggleCertificateSelection: vi.fn(),
  onOpenFile: vi.fn(),
  onEditCertificate: vi.fn(),
  onDeleteCertificate: vi.fn(),
  onDeleteSelectedCertificates: vi.fn(),
  onCertPointerDown: vi.fn(),
  onCertPointerMove: vi.fn(),
  onCertPointerUp: vi.fn(),
  onCertPointerCancel: vi.fn(),
  onCertificateRowClick: vi.fn(),
  onPageChange: vi.fn(),
  getPairedTireCertificate: vi.fn(() => null),
  getColumnWidth: vi.fn(() => 120),
  columnMinimums: {
    select: 44,
    name: 48,
    number: 48,
    type: 48,
    category: 48,
    platform: 48,
    expiry: 48,
    annualReview: 48,
    status: 48,
    attachment: 48,
    actions: 96,
  },
  renderResizableHeader: (label: string) => <th>{label}</th>,
};

function CertificateFilterHarness({ initialState = initialFilterState, rows = [], exportMode = false }: {
  initialState?: FilterState; rows?: CertificateListItem[]; exportMode?: boolean;
}) {
  const [filters, setFilters] = useState(initialState);
  const clearFilters = () => setFilters(initialFilterState);
  return (
    <CertificatesView
      {...staticProps}
      {...filters}
      filteredCertificates={rows}
      totalCertificates={rows.length}
      isSelectionMode={exportMode}
      onSearchQueryChange={(value) => setFilters((current) => ({ ...current, searchQuery: value }))}
      onSelectedTypeChange={(value) => setFilters((current) => ({
        ...current,
        selectedType: value,
        selectedEmarkCategory: "",
        selectedComponentType: "",
        selectedComponentDetail: "",
        selectedRopsKind: "",
      }))}
      onSelectedEmarkCategoryChange={(value) => setFilters((current) => ({
        ...current,
        selectedEmarkCategory: value,
        selectedComponentType: "",
        selectedComponentDetail: "",
        selectedRopsKind: "",
      }))}
      onSelectedComponentTypeChange={(value) => setFilters((current) => ({
        ...current,
        selectedComponentType: value,
        selectedComponentDetail: "",
      }))}
      onSelectedComponentDetailChange={(value) => setFilters((current) => ({ ...current, selectedComponentDetail: value }))}
      onSelectedRopsKindChange={(value) => setFilters((current) => ({ ...current, selectedRopsKind: value }))}
      onSelectedPlatformChange={(value) => setFilters((current) => ({ ...current, selectedPlatform: value }))}
      onClearFilters={clearFilters}
    />
  );
}

afterEach(cleanup);

describe("CertificatesView certificate filters", () => {
  it.each([false, true])("keeps business type first and legacy values blank with export mode %s", (exportMode) => {
    const certificate = toCertificatePayload(createCertificateForm(), null, null);
    const rows: CertificateListItem[] = [{
      ...certificate, id: 11,
      statusInfo: { status: "active", label: "长期有效", color: "success", daysLeft: null },
      annualReviewStatus: getAnnualReviewStatus(certificate, undefined, []),
    }];
    render(<CertificateFilterHarness rows={rows} exportMode={exportMode} />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers[0].textContent).toBe("业务类型");
    expect(headers[1].textContent).toBe(exportMode ? "" : "证书名称");
    expect(screen.getAllByRole("cell")[0].textContent).toBe("");
  });
  it("shows only certificate type and platform when no type is selected", () => {
    render(<CertificateFilterHarness />);

    expect(screen.getAllByRole("combobox")).toHaveLength(3);
    expect(screen.getByLabelText("证书类型筛选")).toBeTruthy();
    expect(screen.getByLabelText("平台分类筛选")).toBeTruthy();
    expect(screen.queryByLabelText("证书分类筛选")).toBeNull();
    expect(screen.queryByLabelText("ROPS种类筛选")).toBeNull();
  });

  it("reveals the EMark cascade and detail options", async () => {
    const user = userEvent.setup();
    render(<CertificateFilterHarness initialState={{ ...initialFilterState, selectedType: "1" }} />);

    await user.selectOptions(screen.getByLabelText("证书分类筛选"), "零部件证书");
    await user.selectOptions(screen.getByLabelText("零部件类型筛选"), "灯具");

    expect(screen.getByLabelText("零部件细分筛选")).toBeTruthy();
    expect(screen.getByRole("option", { name: "前照灯" })).toBeTruthy();
    const comboboxes = screen.getAllByRole("combobox");
    expect(comboboxes[comboboxes.length - 1]?.getAttribute("aria-label")).toBe("整理分类筛选");

    await user.selectOptions(screen.getByLabelText("零部件类型筛选"), "机械联结装置");
    expect(screen.getByRole("option", { name: "牵引" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "前照灯" })).toBeNull();
  });

  it("shows the four ROPS OECD options and no EMark cascade", () => {
    render(<CertificateFilterHarness initialState={{ ...initialFilterState, selectedType: "2" }} />);

    expect(screen.queryByLabelText("证书分类筛选")).toBeNull();
    const ropsSelect = screen.getByLabelText("ROPS种类筛选");
    for (const option of ROPS_KIND_OPTIONS) expect(screen.getByRole("option", { name: option })).toBeTruthy();
    expect(ropsSelect).toBe(screen.getAllByRole("combobox")[1]);
    const comboboxes = screen.getAllByRole("combobox");
    expect(comboboxes[comboboxes.length - 1]?.getAttribute("aria-label")).toBe("整理分类筛选");
  });

  it("does not reveal branch filters for other certificate types", () => {
    render(<CertificateFilterHarness initialState={{ ...initialFilterState, selectedType: "3" }} />);

    expect(screen.getAllByRole("combobox")).toHaveLength(3);
    expect(screen.queryByLabelText("证书分类筛选")).toBeNull();
    expect(screen.queryByLabelText("ROPS种类筛选")).toBeNull();
  });

  it("clears cascade state while preserving the platform until filters are cleared", async () => {
    const user = userEvent.setup();
    render(
      <CertificateFilterHarness
        initialState={{
          ...initialFilterState,
          searchQuery: "灯具",
          selectedType: "1",
          selectedEmarkCategory: "零部件证书",
          selectedComponentType: "灯具",
          selectedComponentDetail: "前照灯",
          selectedPlatform: "P1000",
          annualReviewFocus: true,
        }}
      />,
    );

    await user.selectOptions(screen.getByLabelText("证书类型筛选"), "3");
    expect((screen.getByLabelText("平台分类筛选") as HTMLInputElement).value).toBe("P1000");
    expect(screen.queryByLabelText("证书分类筛选")).toBeNull();

    await user.click(screen.getByRole("button", { name: "清除过滤" }));
    expect((screen.getByLabelText("搜索证书") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("平台分类筛选") as HTMLInputElement).value).toBe("");
    expect(screen.getAllByRole("combobox")).toHaveLength(3);
  });
});
