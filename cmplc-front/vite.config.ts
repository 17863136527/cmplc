import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const userBackend = (env.VITE_USER_BACKEND_URL || "").trim();
  return {
    plugins: [react()],
    base: env.VITE_APP_BASE_PATH || "/",
    server: {
      host: "0.0.0.0",
      port: 5177,
      strictPort: true,
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8007",
          changeOrigin: true,
        },
        ...(userBackend
          ? {
              "/user-api": {
                target: userBackend,
                changeOrigin: true,
                rewrite: (path: string) => path.replace(/^\/user-api/, "/api/user"),
              },
            }
          : {}),
      },
    },
  };
});
