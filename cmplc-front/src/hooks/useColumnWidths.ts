import { useEffect, useState } from "react";
import { COLUMN_WIDTH_STORAGE_KEY, DEFAULT_COLUMN_WIDTHS, type TableKey } from "../constants";

export function useColumnWidths() {
  const [columnWidths, setColumnWidths] = useState<Record<string, Record<string, number>>>(() => {
    try {
      const saved = localStorage.getItem(COLUMN_WIDTH_STORAGE_KEY);
      if (!saved) return DEFAULT_COLUMN_WIDTHS;
      const parsed = JSON.parse(saved);
      return {
        regulations: { ...DEFAULT_COLUMN_WIDTHS.regulations, ...(parsed.regulations || {}) },
        certificates: { ...DEFAULT_COLUMN_WIDTHS.certificates, ...(parsed.certificates || {}) },
      };
    } catch {
      return DEFAULT_COLUMN_WIDTHS;
    }
  });

  useEffect(() => {
    localStorage.setItem(COLUMN_WIDTH_STORAGE_KEY, JSON.stringify(columnWidths));
  }, [columnWidths]);

  const getColumnWidth = (tableKey: TableKey, columnKey: string) => {
    const tableDefaults = DEFAULT_COLUMN_WIDTHS[tableKey] as Record<string, number>;
    return columnWidths[tableKey]?.[columnKey] ?? tableDefaults[columnKey] ?? 120;
  };

  return { setColumnWidths, getColumnWidth };
}
