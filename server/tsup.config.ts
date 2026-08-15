import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  outDir: "dist",
  format: ["esm"],
  target: "node20",
  platform: "node",
  clean: true,
  sourcemap: true,
  /**
   * `@healthify/shared` ships TypeScript source rather than a build artefact, so
   * it has to be compiled into the bundle. Everything else stays external and is
   * resolved from node_modules at runtime, as usual for a server build.
   */
  noExternal: ["@healthify/shared"],
});
