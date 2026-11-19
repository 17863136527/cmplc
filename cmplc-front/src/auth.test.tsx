// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fetchCurrentUser, redirectToLogin } from "./api";
import { AuthProvider } from "./auth";

vi.mock("./api", async (importOriginal) => ({
  ...await importOriginal<typeof import("./api")>(),
  fetchCurrentUser: vi.fn(), redirectToLogin: vi.fn(),
}));
vi.mock("./devLogin", () => ({
  isDevLoginEnabled: () => false, getCookieToken: () => null,
  AUTH_COOKIE_NAME: "test", clearAuthCookie: vi.fn(),
}));
const user = { user_id: "1", username: "editor", name: "Editor", department: "test", can_edit: true };
beforeEach(() => { vi.mocked(fetchCurrentUser).mockReset(); vi.mocked(redirectToLogin).mockReset(); });
afterEach(cleanup);

describe("authentication failure recovery", () => {
  it.each([new ApiError(503, "role service unavailable"), new TypeError("network offline")])("allows retry after service or network failure", async (error) => {
    vi.mocked(fetchCurrentUser).mockRejectedValueOnce(error).mockResolvedValueOnce(user);
    render(<AuthProvider><div>Private workspace</div></AuthProvider>);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Private workspace")).toBeNull();
    expect(redirectToLogin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("Private workspace")).toBeTruthy();
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it("redirects only a confirmed 401", async () => {
    vi.mocked(fetchCurrentUser).mockRejectedValue(new ApiError(401, "expired"));
    render(<AuthProvider><div>Private workspace</div></AuthProvider>);
    await waitFor(() => expect(redirectToLogin).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Private workspace")).toBeNull();
  });

  it("ignores a completed request after unmount", async () => {
    let resolve!: (value: typeof user) => void;
    vi.mocked(fetchCurrentUser).mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = render(<AuthProvider><div>Private workspace</div></AuthProvider>);
    view.unmount();
    await act(async () => { resolve(user); });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });
});
