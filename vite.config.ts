import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build:single` で1ファイルのHTMLにまとめる（ブラウザで試す用）。
// Tauri は通常の `npm run build`（dist/）を使う。
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === "single" ? [viteSingleFile()] : [])],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { outDir: mode === "single" ? "dist-single" : "dist", target: "safari15" },
}));
