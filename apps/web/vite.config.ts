import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const audioEngineEntry = fileURLToPath(
  new URL("../../packages/audio-engine/src/index.ts", import.meta.url),
);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@djmyx/audio-engine": audioEngineEntry,
    },
  },
  server: {
    port: 5173,
  },
});
