var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(function (_a) {
    var mode = _a.mode;
    var env = loadEnv(mode, process.cwd(), "");
    var userBackend = (env.VITE_USER_BACKEND_URL || "").trim();
    return {
        plugins: [react()],
        base: env.VITE_APP_BASE_PATH || "/",
        server: {
            host: "0.0.0.0",
            port: 5177,
            strictPort: true,
            proxy: __assign({ "/api": {
                    target: "http://127.0.0.1:8007",
                    changeOrigin: true,
                } }, (userBackend
                ? {
                    "/user-api": {
                        target: userBackend,
                        changeOrigin: true,
                        rewrite: function (path) { return path.replace(/^\/user-api/, "/api/user"); },
                    },
                }
                : {})),
        },
    };
});
