// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FilePreviewModal } from "./FilePreviewModal";
import { api, ApiError } from "../api";

afterEach(cleanup);

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => "blob:mock");
  URL.revokeObjectURL = vi.fn();
});

describe("FilePreviewModal", () => {
  it("renders pdf preview in iframe", async () => {
    vi.spyOn(api, "previewAttachment").mockResolvedValue({ url: "blob:mock", mime: "application/pdf", fileName: "scan.pdf" });
    render(<FilePreviewModal filePath="objects/aa.pdf" fileName="scan.pdf" onClose={vi.fn()} />);
    const frame = (await screen.findByTitle("文件预览")) as HTMLIFrameElement;
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.src).toBe("blob:mock");
  });

  it("renders image preview for image mime", async () => {
    vi.spyOn(api, "previewAttachment").mockResolvedValue({ url: "blob:mock", mime: "image/png", fileName: "scan.png" });
    render(<FilePreviewModal filePath="objects/aa.png" fileName="scan.png" onClose={vi.fn()} />);
    const image = (await screen.findByAltText("scan.png")) as HTMLImageElement;
    expect(image.src).toBe("blob:mock");
    expect(screen.queryByRole("button", { name: "在新窗口打开" })).toBeNull();
  });

  it("opens pdf preview in a new window", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.spyOn(api, "previewAttachment").mockResolvedValue({ url: "blob:mock", mime: "application/pdf", fileName: "scan.pdf" });
    render(<FilePreviewModal filePath="objects/aa.pdf" fileName="scan.pdf" onClose={vi.fn()} />);
    const openButton = await screen.findByRole("button", { name: "在新窗口打开" });
    fireEvent.click(openButton);
    expect(openSpy).toHaveBeenCalledWith("blob:mock", "_blank");
    openSpy.mockRestore();
  });

  it("offers download when format unsupported", async () => {
    vi.spyOn(api, "previewAttachment").mockRejectedValue(new ApiError(415, "该格式不支持在线预览，请下载查看。"));
    const download = vi.spyOn(api, "downloadAttachmentByPath").mockResolvedValue("note.txt");
    render(<FilePreviewModal filePath="objects/aa.txt" fileName="note.txt" onClose={vi.fn()} />);
    await screen.findByText(/不支持在线预览/);
    fireEvent.click(screen.getByRole("button", { name: /下载原件/ }));
    await waitFor(() => expect(download).toHaveBeenCalledWith("objects/aa.txt", "note.txt"));
  });
});