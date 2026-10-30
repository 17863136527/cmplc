import { useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type SetStateAction } from "react";
import type { Certificate, Regulation } from "../types";
import { DRAG_ACTIVATION_DELAY_MS, DRAG_MOVE_TOLERANCE_PX, type TableKey } from "../constants";
import { mergeSubsetOrder } from "../utils/pagination";
import { api } from "../api";
import { useAuth } from "../auth";
import type { ToastKind } from "../components/ToastViewport";

type Notify = (kind: ToastKind, title: string, detail?: string, duration?: number) => void;
type PendingDrag = {
  pointerId: number;
  index: number;
  startX: number;
  startY: number;
  row: HTMLTableRowElement;
  timerId: number;
};

type TableInteractionsOptions = {
  processedCertificates: Certificate[];
  paginatedCertificates: Certificate[];
  regulations: Regulation[];
  paginatedRegulations: Regulation[];
  fetchData: () => Promise<void>;
  notify: Notify;
  setViewingCertificate: Dispatch<SetStateAction<Certificate | null>>;
  setViewingRegulation: Dispatch<SetStateAction<Regulation | null>>;
  getColumnWidth: (tableKey: TableKey, columnKey: string) => number;
  setColumnWidths: Dispatch<SetStateAction<Record<string, Record<string, number>>>>;
};

const isSortIgnoredTarget = (target: EventTarget | null) => target instanceof Element
  && Boolean(target.closest("button, input, select, textarea, a, .attachment-link, .file-clear, .column-resize-handle"));

const getPointerRowIndex = (
  event: ReactPointerEvent,
  attributeName: "data-cert-index" | "data-reg-index",
) => {
  const element = document.elementFromPoint(event.clientX, event.clientY);
  const row = element instanceof Element ? element.closest(`tr[${attributeName}]`) : null;
  const value = row?.getAttribute(attributeName);
  if (value === undefined || value === null) return null;
  const index = Number(value);
  return Number.isInteger(index) ? index : null;
};

export function useTableInteractions({
  processedCertificates,
  paginatedCertificates,
  regulations,
  paginatedRegulations,
  fetchData,
  notify,
  setViewingCertificate,
  setViewingRegulation,
  getColumnWidth,
  setColumnWidths,
}: TableInteractionsOptions) {
  const { canEdit } = useAuth();
  const [draggedCertIndex, setDraggedCertIndex] = useState<number | null>(null);
  const [dragOverCertIndex, setDragOverCertIndex] = useState<number | null>(null);
  const [draggedRegIndex, setDraggedRegIndex] = useState<number | null>(null);
  const [dragOverRegIndex, setDragOverRegIndex] = useState<number | null>(null);
  const draggedCertIndexRef = useRef<number | null>(null);
  const dragOverCertIndexRef = useRef<number | null>(null);
  const draggedRegIndexRef = useRef<number | null>(null);
  const dragOverRegIndexRef = useRef<number | null>(null);
  const pendingCertDragRef = useRef<PendingDrag | null>(null);
  const pendingRegDragRef = useRef<PendingDrag | null>(null);
  const suppressNextRowClickRef = useRef(false);
  const columnResizeRef = useRef<{
    tableKey: TableKey;
    columnKey: string;
    startX: number;
    startWidth: number;
    minWidth: number;
    maxWidth: number;
  } | null>(null);

  const resetCertDragState = () => {
    if (pendingCertDragRef.current) window.clearTimeout(pendingCertDragRef.current.timerId);
    pendingCertDragRef.current = null;
    draggedCertIndexRef.current = null;
    dragOverCertIndexRef.current = null;
    setDraggedCertIndex(null);
    setDragOverCertIndex(null);
  };
  const resetRegDragState = () => {
    if (pendingRegDragRef.current) window.clearTimeout(pendingRegDragRef.current.timerId);
    pendingRegDragRef.current = null;
    draggedRegIndexRef.current = null;
    dragOverRegIndexRef.current = null;
    setDraggedRegIndex(null);
    setDragOverRegIndex(null);
  };
  const activateDrag = (
    pending: PendingDrag,
    draggedRef: typeof draggedCertIndexRef,
    dragOverRef: typeof dragOverCertIndexRef,
    setDragged: Dispatch<SetStateAction<number | null>>,
    setDragOver: Dispatch<SetStateAction<number | null>>,
  ) => {
    draggedRef.current = pending.index;
    dragOverRef.current = pending.index;
    setDragged(pending.index);
    setDragOver(pending.index);
    pending.row.setPointerCapture(pending.pointerId);
  };
  const movedBeyondTolerance = (pending: PendingDrag, event: ReactPointerEvent) => Math.hypot(
    event.clientX - pending.startX,
    event.clientY - pending.startY,
  ) > DRAG_MOVE_TOLERANCE_PX;

  const handleCertificateRowClick = (event: React.MouseEvent<HTMLTableRowElement>, certificate: Certificate) => {
    if (suppressNextRowClickRef.current) {
      suppressNextRowClickRef.current = false;
      return;
    }
    if (!isSortIgnoredTarget(event.target)) setViewingCertificate(certificate);
  };
  const handleRegulationRowClick = (event: React.MouseEvent<HTMLTableRowElement>, regulation: Regulation) => {
    if (suppressNextRowClickRef.current) {
      suppressNextRowClickRef.current = false;
      return;
    }
    if (!isSortIgnoredTarget(event.target)) setViewingRegulation(regulation);
  };

  const startColumnResize = (
    event: ReactPointerEvent<HTMLSpanElement>,
    tableKey: TableKey,
    columnKey: string,
    minWidth = 56,
    maxWidth = 420,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    columnResizeRef.current = {
      tableKey,
      columnKey,
      startX: event.clientX,
      startWidth: Math.max(getColumnWidth(tableKey, columnKey), minWidth),
      minWidth,
      maxWidth: Math.max(maxWidth, minWidth),
    };
    const handleMove = (pointerEvent: PointerEvent) => {
      const resize = columnResizeRef.current;
      if (!resize) return;
      const nextWidth = Math.min(
        resize.maxWidth,
        Math.max(resize.minWidth, resize.startWidth + pointerEvent.clientX - resize.startX),
      );
      setColumnWidths((current) => ({
        ...current,
        [resize.tableKey]: { ...current[resize.tableKey], [resize.columnKey]: nextWidth },
      }));
    };
    const handleUp = () => {
      columnResizeRef.current = null;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };
  const renderResizableHeader = (
    label: string,
    tableKey: TableKey,
    columnKey: string,
    options: { min?: number; max?: number; align?: "left" | "right" | "center" } = {},
  ) => (
    <th className="resizable-th" style={{ width: Math.max(getColumnWidth(tableKey, columnKey), options.min ?? 0), textAlign: options.align }}>
      <span>{label}</span>
      <span className="column-resize-handle" onPointerDown={(event) => startColumnResize(event, tableKey, columnKey, options.min, options.max)} />
    </th>
  );

  const applyCertificateOrder = async (sourceIndex: number, targetIndex: number) => {
    if (sourceIndex === targetIndex) {
      resetCertDragState();
      return false;
    }
    try {
      await api.updateCertificatesOrder(mergeSubsetOrder(processedCertificates, paginatedCertificates, sourceIndex, targetIndex));
      void fetchData();
      return true;
    } catch (error) {
      notify("error", "证书排序失败", String(error));
      return false;
    } finally {
      resetCertDragState();
    }
  };
  const applyRegulationOrder = async (sourceIndex: number, targetIndex: number) => {
    if (sourceIndex === targetIndex) {
      resetRegDragState();
      return false;
    }
    try {
      await api.updateRegulationsOrder(mergeSubsetOrder(regulations, paginatedRegulations, sourceIndex, targetIndex));
      void fetchData();
      return true;
    } catch (error) {
      notify("error", "法规排序失败", String(error));
      return false;
    } finally {
      resetRegDragState();
    }
  };

  const startPendingDrag = (
    event: ReactPointerEvent<HTMLTableRowElement>,
    index: number,
    pendingRef: typeof pendingCertDragRef,
    activate: (pending: PendingDrag) => void,
  ) => {
    if (event.button !== 0 || isSortIgnoredTarget(event.target)) return;
    const pending: PendingDrag = {
      pointerId: event.pointerId,
      index,
      startX: event.clientX,
      startY: event.clientY,
      row: event.currentTarget,
      timerId: 0,
    };
    pending.timerId = window.setTimeout(() => {
      if (pendingRef.current?.pointerId !== pending.pointerId) return;
      activate(pending);
      pendingRef.current = null;
    }, DRAG_ACTIVATION_DELAY_MS);
    pendingRef.current = pending;
  };
  const movePendingDrag = (
    event: ReactPointerEvent<HTMLTableRowElement>,
    pendingRef: typeof pendingCertDragRef,
    draggedRef: typeof draggedCertIndexRef,
    dragOverRef: typeof dragOverCertIndexRef,
    setDragOver: Dispatch<SetStateAction<number | null>>,
    attributeName: "data-cert-index" | "data-reg-index",
  ) => {
    if (pendingRef.current) {
      if (movedBeyondTolerance(pendingRef.current, event)) {
        window.clearTimeout(pendingRef.current.timerId);
        pendingRef.current = null;
      }
      return;
    }
    if (draggedRef.current === null) return;
    const targetIndex = getPointerRowIndex(event, attributeName);
    if (targetIndex !== null && targetIndex !== dragOverRef.current) {
      dragOverRef.current = targetIndex;
      setDragOver(targetIndex);
    }
  };
  const finishPendingDrag = async (
    event: ReactPointerEvent<HTMLTableRowElement>,
    pendingRef: typeof pendingCertDragRef,
    draggedRef: typeof draggedCertIndexRef,
    dragOverRef: typeof dragOverCertIndexRef,
    attributeName: "data-cert-index" | "data-reg-index",
    reset: () => void,
    applyOrder: (sourceIndex: number, targetIndex: number) => Promise<boolean>,
  ) => {
    if (pendingRef.current) {
      window.clearTimeout(pendingRef.current.timerId);
      pendingRef.current = null;
      return;
    }
    const sourceIndex = draggedRef.current;
    if (sourceIndex === null) return;
    const targetIndex = getPointerRowIndex(event, attributeName) ?? dragOverRef.current;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (targetIndex === null || sourceIndex === targetIndex) {
      suppressNextRowClickRef.current = true;
      reset();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    suppressNextRowClickRef.current = true;
    await applyOrder(sourceIndex, targetIndex);
  };

  return {
    draggedCertIndex,
    dragOverCertIndex,
    draggedRegIndex,
    dragOverRegIndex,
    resetCertDragState,
    resetRegDragState,
    handleCertificateRowClick,
    handleRegulationRowClick,
    renderResizableHeader,
    handleCertPointerDown: (event: ReactPointerEvent<HTMLTableRowElement>, index: number) => {
      if (!canEdit) return;
      startPendingDrag(
      event,
      index,
      pendingCertDragRef,
      (pending) => activateDrag(pending, draggedCertIndexRef, dragOverCertIndexRef, setDraggedCertIndex, setDragOverCertIndex),
    );
    },
    handleCertPointerMove: (event: ReactPointerEvent<HTMLTableRowElement>) => movePendingDrag(
      event,
      pendingCertDragRef,
      draggedCertIndexRef,
      dragOverCertIndexRef,
      setDragOverCertIndex,
      "data-cert-index",
    ),
    handleCertPointerUp: (event: ReactPointerEvent<HTMLTableRowElement>) => finishPendingDrag(
      event,
      pendingCertDragRef,
      draggedCertIndexRef,
      dragOverCertIndexRef,
      "data-cert-index",
      resetCertDragState,
      applyCertificateOrder,
    ),
    handleRegPointerDown: (event: ReactPointerEvent<HTMLTableRowElement>, index: number) => {
      if (!canEdit) return;
      startPendingDrag(
      event,
      index,
      pendingRegDragRef,
      (pending) => activateDrag(pending, draggedRegIndexRef, dragOverRegIndexRef, setDraggedRegIndex, setDragOverRegIndex),
      );
    },
    handleRegPointerMove: (event: ReactPointerEvent<HTMLTableRowElement>) => movePendingDrag(
      event,
      pendingRegDragRef,
      draggedRegIndexRef,
      dragOverRegIndexRef,
      setDragOverRegIndex,
      "data-reg-index",
    ),
    handleRegPointerUp: (event: ReactPointerEvent<HTMLTableRowElement>) => finishPendingDrag(
      event,
      pendingRegDragRef,
      draggedRegIndexRef,
      dragOverRegIndexRef,
      "data-reg-index",
      resetRegDragState,
      applyRegulationOrder,
    ),
  };
}
