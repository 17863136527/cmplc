import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type MouseEvent } from "react";

const SAFE_MARGIN = 12;
const DRAG_THRESHOLD = 6;
type Position = { x: number; y: number };
type Drag = { pointerId: number; startX: number; startY: number; origin: Position; active: boolean };

export function useDraggableDialog(openKey: unknown = true) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef<Position>({ x: 0, y: 0 });
  const dragRef = useRef<Drag | null>(null);
  const suppressClickUntil = useRef(0);
  const [position, setPosition] = useState<Position>({ x: 0, y: 0 });

  const moveTo = (next: Position) => {
    const element = dialogRef.current;
    if (!element) return;
    const viewport = window.visualViewport;
    element.style.setProperty("--dialog-available-height", `${(viewport?.height ?? window.innerHeight) - SAFE_MARGIN * 2}px`);
    element.style.setProperty("--dialog-available-width", `${(viewport?.width ?? window.innerWidth) - SAFE_MARGIN * 2}px`);
    const rect = element.getBoundingClientRect();
    const left = (viewport?.offsetLeft ?? 0) + SAFE_MARGIN;
    const top = (viewport?.offsetTop ?? 0) + SAFE_MARGIN;
    const right = left + (viewport?.width ?? window.innerWidth) - SAFE_MARGIN * 2;
    const bottom = top + (viewport?.height ?? window.innerHeight) - SAFE_MARGIN * 2;
    const baseX = rect.left - positionRef.current.x;
    const baseY = rect.top - positionRef.current.y;
    const x = Math.min(Math.max(next.x, left - baseX), Math.max(left, right - rect.width) - baseX);
    const y = Math.min(Math.max(next.y, top - baseY), Math.max(top, bottom - rect.height) - baseY);
    const clamped = { x, y };
    positionRef.current = clamped;
    // 更新 DOM 后再接收下一次指针事件，避免布局测量落后于 React 渲染。
    element.style.translate = `${x}px ${y}px`;
    setPosition(clamped);
  };

  useLayoutEffect(() => {
    if (!openKey) return;
    positionRef.current = { x: 0, y: 0 };
    if (dialogRef.current) dialogRef.current.style.translate = "0px 0px";
    dragRef.current = null;
    const correctBounds = () => moveTo(positionRef.current);
    correctBounds();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(correctBounds);
    if (dialogRef.current) observer?.observe(dialogRef.current);
    window.addEventListener("resize", correctBounds);
    window.visualViewport?.addEventListener("resize", correctBounds);
    window.visualViewport?.addEventListener("scroll", correctBounds);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", correctBounds);
      window.visualViewport?.removeEventListener("resize", correctBounds);
      window.visualViewport?.removeEventListener("scroll", correctBounds);
    };
  }, [openKey]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest("button, input, select, textarea, a, [role='button'], [contenteditable='true']")) return;
    dragRef.current = {
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      origin: { ...positionRef.current }, active: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.active && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
    drag.active = true;
    event.preventDefault();
    moveTo({ x: drag.origin.x + dx, y: drag.origin.y + dy });
  };
  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    if (dragRef.current.active) suppressClickUntil.current = Date.now() + 300;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onClickCapture = (event: MouseEvent) => {
    const interactive = event.target instanceof Element
      && event.target.closest("button, input, select, textarea, a, [role='button']");
    if (!interactive && event.detail > 0 && Date.now() < suppressClickUntil.current) {
      suppressClickUntil.current = 0;
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return {
    dialogRef,
    dialogProps: { ref: dialogRef, style: { translate: `${position.x}px ${position.y}px` } as CSSProperties, onClickCapture },
    handleProps: { onPointerDown, onPointerMove, onPointerUp: finishDrag, onPointerCancel: finishDrag, onLostPointerCapture: finishDrag },
  };
}
