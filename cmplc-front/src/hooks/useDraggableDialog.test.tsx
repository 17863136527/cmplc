// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDraggableDialog } from "./useDraggableDialog";

function Harness({ open = true }: { open?: boolean }) {
  const { dialogProps, handleProps } = useDraggableDialog(open);
  return open ? <div {...dialogProps} role="dialog">
    <header {...handleProps}>标题<button>关闭</button></header>
    <input aria-label="正文" />
  </div> : null;
}

let width = 800;
let height = 600;
let resizeCallback: ResizeObserverCallback;
const pointer = { pointerId: 1, isPrimary: true, button: 0, clientX: 400, clientY: 120 };

beforeEach(() => {
  width = 800;
  height = 600;
  vi.stubGlobal("PointerEvent", class extends MouseEvent {
    pointerId: number;
    isPrimary: boolean;
    constructor(type: string, props: PointerEventInit) {
      super(type, props);
      this.pointerId = props.pointerId ?? 1;
      this.isPrimary = props.isPrimary ?? true;
    }
  });
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) { resizeCallback = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(window, "innerWidth", "get").mockImplementation(() => width);
  vi.spyOn(window, "innerHeight", "get").mockImplementation(() => height);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const [x, y] = (this.style.translate || "0px 0px").split(" ").map(Number.parseFloat);
    const availableWidth = Math.min(width - 24, 400);
    const availableHeight = Math.min(height - 24, 300);
    return { left: (width - availableWidth) / 2 + x, top: (height - availableHeight) / 2 + y,
      width: availableWidth, height: availableHeight, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  });
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => true);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("dialog dragging", () => {
  it("starts only beyond six pixels and ignores form controls", () => {
    render(<Harness />);
    const header = screen.getByText("标题");
    fireEvent.pointerDown(header, pointer);
    fireEvent.pointerMove(header, { ...pointer, clientX: 406 });
    expect(screen.getByRole("dialog").style.translate).toBe("0px 0px");
    fireEvent.pointerMove(header, { ...pointer, clientX: 407 });
    expect(screen.getByRole("dialog").style.translate).toBe("7px 0px");
    fireEvent.pointerUp(header, pointer);
    fireEvent.pointerDown(screen.getByText("关闭"), pointer);
    fireEvent.pointerMove(header, { ...pointer, clientX: 450 });
    expect(screen.getByRole("dialog").style.translate).toBe("7px 0px");
  });

  it("clamps all edges and repositions after viewport/content resize", () => {
    render(<Harness />);
    const header = screen.getByText("标题");
    fireEvent.pointerDown(header, pointer);
    fireEvent.pointerMove(header, { ...pointer, clientX: -2000, clientY: -2000 });
    expect(screen.getByRole("dialog").style.translate).toBe("-188px -138px");
    fireEvent.pointerMove(header, { ...pointer, clientX: 2000, clientY: 2000 });
    expect(screen.getByRole("dialog").style.translate).toBe("188px 138px");
    fireEvent.pointerUp(header, pointer);
    width = 390;
    height = 350;
    fireEvent(window, new Event("resize"));
    expect(screen.getByRole("dialog").style.translate).toBe("0px 13px");
    height = 250;
    act(() => resizeCallback([], {} as ResizeObserver));
    expect(screen.getByRole("dialog").style.translate).toBe("0px 0px");
  });

  it("resets on reopen and suppresses the pointer click following a drag", () => {
    const { rerender } = render(<Harness />);
    const header = screen.getByText("标题");
    const onClick = vi.fn();
    screen.getByRole("dialog").addEventListener("click", onClick);
    fireEvent.pointerDown(header, pointer);
    fireEvent.pointerMove(header, { ...pointer, clientX: 440 });
    fireEvent.pointerUp(header, pointer);
    fireEvent.click(header, { detail: 1 });
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(header, { detail: 0 });
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Harness open={false} />);
    rerender(<Harness />);
    expect(screen.getByRole("dialog").style.translate).toBe("0px 0px");
  });

  it.each(["mouse", "touch", "pen"])("supports %s pointers and stops on cancellation", (pointerType) => {
    render(<Harness />);
    const header = screen.getByText("标题");
    fireEvent.pointerDown(header, { ...pointer, pointerType });
    fireEvent.pointerMove(header, { ...pointer, pointerType, clientX: 430 });
    expect(screen.getByRole("dialog").style.translate).toBe("30px 0px");
    fireEvent.pointerCancel(header, { ...pointer, pointerType });
    fireEvent.pointerMove(header, { ...pointer, pointerType, clientX: 460 });
    expect(screen.getByRole("dialog").style.translate).toBe("30px 0px");
  });
});
