import { md5 } from "./utils/md5";

export const AUTH_COOKIE_NAME = "toolchain_rdp_token";
const REFRESH_COOKIE_NAME = "toolchain_rdp_refresh";
const SUCCESS_CODES = [200, 201, 2000];

const userApiPrefix = import.meta.env.VITE_USER_API_PREFIX || "/user-api";

export const isDevLoginEnabled = () =>
  import.meta.env.DEV && import.meta.env.VITE_USE_DEV_LOGIN !== "false";

export function getCookieToken(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length !== 2) return null;
  const token = parts.pop()?.split(";").shift();
  return token || null;
}

export function clearAuthCookie() {
  for (const name of [AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME]) {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

function setAuthTokenCookies(access: string, refresh?: string) {
  document.cookie = `${AUTH_COOKIE_NAME}=${access}; path=/; max-age=${60 * 60 * 12}`;
  if (refresh) {
    document.cookie = `${REFRESH_COOKIE_NAME}=${refresh}; path=/; max-age=${60 * 60 * 24 * 7}`;
  }
}

function unwrap<T>(payload: unknown): T {
  if (!payload || typeof payload !== "object") {
    throw new Error("响应无效");
  }
  const wrapped = payload as { code?: number; message?: string; msg?: string; data?: T };
  if (typeof wrapped.code === "number") {
    if (!SUCCESS_CODES.includes(wrapped.code)) {
      throw new Error(String(wrapped.message || wrapped.msg || "请求失败"));
    }
    if (wrapped.data === undefined || wrapped.data === null) {
      throw new Error("响应缺少 data");
    }
    return wrapped.data;
  }
  return payload as T;
}

async function userRequest<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(`${userApiPrefix}${path}`, { ...init, headers, credentials: "include" });
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const detail = payload && typeof payload === "object"
      ? String((payload as { message?: string; msg?: string; detail?: string }).message
        || (payload as { msg?: string }).msg
        || (payload as { detail?: string }).detail
        || "")
      : "";
    throw new Error(detail || response.statusText || "请求失败");
  }
  return unwrap<T>(payload);
}

export type CaptchaData = {
  key: string | number;
  image_base: string;
};

export function getCaptcha() {
  return userRequest<CaptchaData>("/captcha/");
}

export async function legacyLogin(input: { username: string; password: string; captcha: string; captchaKey: string }) {
  const data = await userRequest<{ access: string; refresh?: string }>("/login/", {
    method: "POST",
    body: JSON.stringify({
      username: input.username.trim(),
      password: md5(input.password),
      captcha: input.captcha,
      captchaKey: input.captchaKey,
    }),
  });
  if (!data.access) {
    throw new Error("登录响应缺少 access token");
  }
  setAuthTokenCookies(data.access, data.refresh);
  return data;
}

export type DevUserInfo = {
  username?: string;
  name?: string;
  pwd_change_count?: number;
};

export function getDevUserInfo(token: string) {
  return userRequest<DevUserInfo>("/system/user/user_info/", {}, token);
}

export function loginChangePassword(input: { username: string; password: string; passwordRegain: string }, token: string) {
  return userRequest<unknown>("/system/user/login_change_password/", {
    method: "POST",
    body: JSON.stringify({
      username: input.username,
      password: md5(input.password),
      password_regain: md5(input.passwordRegain),
    }),
  }, token);
}
