// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import { ApiError, api, fetchCurrentUser, stagePendingFile } from "./api";

afterEach(() => vi.unstubAllGlobals());

it("retains the HTTP status of a current-user failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "service unavailable" }), { status: 503 })));
  await expect(fetchCurrentUser()).rejects.toMatchObject({ name: "ApiError", status: 503, message: "service unavailable" });
});

it("keeps a failed upload staged for explicit retry", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "upload failed" }), { status: 503 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ file_path: "objects/test.pdf" }), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const token = stagePendingFile(new File(["data"], "test.pdf"));
  await expect(api.copyFileToAttachments(token)).rejects.toBeInstanceOf(ApiError);
  await expect(api.copyFileToAttachments(token)).resolves.toBe("objects/test.pdf");
  expect(fetch).toHaveBeenCalledTimes(2);
});
