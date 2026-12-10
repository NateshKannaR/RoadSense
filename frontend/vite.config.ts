import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Standalone development only. Vercel serves these routes through the gateway.
  const localApi =
    loadEnv(mode, ".", "ROADPATCH_DEV_").ROADPATCH_DEV_API_URL ||
    "http://127.0.0.1:8008";

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": { target: localApi, ws: true },
        "/docs": localApi,
        "/openapi.json": localApi,
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            three: ["three", "@react-three/fiber", "@react-three/drei"],
            charts: ["recharts"],
          },
        },
      },
    },
  };
});
