// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AttachmentUploadPanel } from "./AttachmentUploadPanel";
import { hasBlockingAttachments, toSavedAttachments, type AttachmentDraftItem } from "../utils/attachments";

afterEach(cleanup);

describe("AttachmentUploadPanel", () => {
  it("supports selecting multiple files and renders single-frame attachment rows with status, retry, preview and remove", () => {
    const onAddFiles = vi.fn();
    const onRetryFile = vi.fn();
    const onRemoveFile = vi.fn();
    const onPreviewFile = vi.fn();

    const items: AttachmentDraftItem[] = [
      { uid: "u1", file_path: "att/a.pdf", file_name: "证书主件.pdf", status: "done" },
      { uid: "u2", file_path: null, file_name: "附页.png", status: "uploading" },
      {
        uid: "u3",
        file_path: null,
        file_name: "坏件.pdf",
        status: "error",
        error: "HTTP 400：附件为空。",
        file: new File(["x"], "坏件.pdf", { type: "application/pdf" }),
      },
    ];

    render(
      <AttachmentUploadPanel
        label="证书扫描件附件"
        hint="点击或拖放添加文件"
        items={items}
        onAddFiles={onAddFiles}
        onRetryFile={onRetryFile}
        onRemoveFile={onRemoveFile}
        onPreviewFile={onPreviewFile}
      />,
    );

    expect(hasBlockingAttachments(items)).toBe(true);
    expect(toSavedAttachments(items)).toEqual([{ file_path: "att/a.pdf", file_name: "证书主件.pdf" }]);

    expect(screen.getByText(/共 3 个附件/)).toBeTruthy();
    expect(screen.getByText(/上传失败：HTTP 400：附件为空。/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "证书主件.pdf" }));
    expect(onPreviewFile).toHaveBeenCalledWith("att/a.pdf", "证书主件.pdf");

    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetryFile).toHaveBeenCalledWith("u3");

    fireEvent.click(screen.getByRole("button", { name: "移除附件 附页.png" }));
    expect(onRemoveFile).toHaveBeenCalledWith("u2");

    const fileInput = screen.getByLabelText("选择证书扫描件附件") as HTMLInputElement;
    expect(fileInput.multiple).toBe(true);
    const f1 = new File(["1"], "1.pdf", { type: "application/pdf" });
    const f2 = new File(["2"], "2.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [f1, f2] } });
    expect(onAddFiles).toHaveBeenCalledWith([f1, f2]);
  });
});
