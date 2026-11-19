// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { COLUMN_WIDTH_STORAGE_KEY, DEFAULT_COLUMN_WIDTHS } from "../constants";
import { useColumnWidths } from "./useColumnWidths";

afterEach(() => { cleanup(); localStorage.clear(); });

it("adds business type width while preserving old saved widths", () => {
  localStorage.setItem(COLUMN_WIDTH_STORAGE_KEY, JSON.stringify({ certificates: { name: 321 } }));
  const { result } = renderHook(useColumnWidths);
  expect(result.current.getColumnWidth("certificates", "name")).toBe(321);
  expect(result.current.getColumnWidth("certificates", "businessType")).toBe(DEFAULT_COLUMN_WIDTHS.certificates.businessType);
});
