/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";

// If launched from a Windows junction/symlink (e.g. Dropbox Desktop backup),
// normalize process.cwd() to the real path so Vite and esbuild stay on identical roots.
const realCwd = fs.realpathSync.native ? fs.realpathSync.native(process.cwd()) : fs.realpathSync(process.cwd());
if (process.cwd() !== realCwd) {
  process.chdir(realCwd);
}

const projectRoot = realCwd;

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
  build: {
    rollupOptions: {
      output: {
        /*
          Libraries change on the cadence of `npm update`; application code
          changes several times a day. Bundling them together means every deploy
          invalidates the whole download, including the ~600 kB of React and
          recharts that did not change.

          Splitting them is what makes the cache useful: a normal deploy
          re-downloads only the app chunk. Grouped by library rather than by
          module so the chunk boundaries stay stable across builds.
        */
        manualChunks: (id: string) => {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("recharts") || id.includes("d3-")) return "charts";
          /*
            The runtime only — not react-router, not the Radix packages.

            Those depend on other third-party modules, so grouping them here
            made `vendor` and `react` import each other and rollup reported a
            circular chunk. React itself has no dependencies, which is what
            makes it a safe boundary.
          */
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return "react";
          return "vendor";
        },
      },
    },
    // The charts chunk is legitimately large and is loaded on demand. Raised so
    // the warning stays meaningful for chunks that are genuinely a problem.
    chunkSizeWarningLimit: 700,
  },
  /*
    `progress.tsx` is only reached through a lazily-loaded route, so Vite's
    startup scan does not see this import and discovers it later, on the first
    navigation that renders a progress bar. Discovery re-runs the optimizer and
    then forces a full page reload mid-session, and on Windows that second pass
    has been crashing the dev server outright (`Cannot read properties of
    undefined (reading 'imports')`).

    Naming it here puts it in the first pass with everything else, so there is
    no second pass to go wrong.
  */
  optimizeDeps: {
    include: [
      "@radix-ui/react-avatar",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-label",
      "@radix-ui/react-popover",
      "@radix-ui/react-progress",
      "@radix-ui/react-scroll-area",
      "@radix-ui/react-select",
      "@radix-ui/react-separator",
      "@radix-ui/react-slot",
      "@radix-ui/react-tabs",
      "@radix-ui/react-tooltip",
      "lucide-react",
      "clsx",
      "tailwind-merge",
      "date-fns",
      "react-hook-form",
      "react-hot-toast",
      "react-router-dom",
      "zustand",
      "@tanstack/react-query",
    ],
  },
  server: {
    port: 3000,
    strictPort: true,
    fs: {
      strict: false,
    },
    proxy: {
      // Keeps the browser on one origin in development, so there is no CORS
      // preflight locally. Production points VITE_API_BASE_URL at the real API.
      "/api": {
        target: "http://localhost:8000",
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
