/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_PREFIX?: string;
  readonly VITE_APP_BASE_PATH?: string;
  readonly VITE_DEV_BYPASS_AUTH?: string;
  readonly VITE_USE_DEV_LOGIN?: string;
  readonly VITE_USER_API_PREFIX?: string;
  readonly VITE_USER_BACKEND_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
