/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "./src"),
      // `shared` ships TypeScript source, so point Vite straight at it rather
      // than letting it try to pre-bundle a package with no build output.
      "@healthify/shared": path.resolve(projectRoot, "../shared/src/index.ts"),
    },
  },
  server: {
    proxy: {
      // Keeps the browser on one origin in development, so there is no CORS
      // preflight locally. Production points VITE_API_BASE_URL at the real API.
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
