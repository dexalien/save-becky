import { defineConfig } from "vite";

export default defineConfig({
  define: { global: "globalThis" },
  resolve: { alias: { buffer: "buffer/" } },
  optimizeDeps: { include: ["buffer", "@anchor-lang/core", "@pm-amm/sdk"] },
  server: { port: 3000, proxy: { "/api": "http://localhost:8787" } },
});
