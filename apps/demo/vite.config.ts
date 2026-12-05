import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig(({ command }) => ({
  // Relative asset paths in the production build so the demo works from a sub-path (GitHub Pages).
  base: command === "build" ? "./" : "/",
  resolve: {
    alias: {
      "@belt/engine": fileURLToPath(new URL("../../packages/engine/src/index.ts", import.meta.url)),
    },
  },
}));
