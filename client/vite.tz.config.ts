/// <reference types="vitest/config" />
import { mergeConfig } from "vite";
import baseConfig from "./vite.config";

/**
 * The client suite, run again under a timezone west of UTC.
 *
 * Almost every date bug in this application has been an off-by-one-day that is
 * invisible in the developer's own zone. The team's zone is Asia/Kolkata, which
 * is *east* of UTC — and the failure mode being guarded against only appears to
 * the west. A suite that only ever runs in one zone would go green on code that
 * is broken for half the planet.
 *
 * `TZ` is set through Vitest's config rather than the shell so it works
 * identically on Windows, where `TZ=... npm test` is not a thing.
 */
export default mergeConfig(baseConfig, {
  test: {
    env: { TZ: "America/New_York" },
    setupFiles: ["./src/test/setup.ts", "./src/test/assert-timezone.ts"],
  },
});
