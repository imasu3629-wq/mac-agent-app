import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build:single` で1ファイルのHTMLにまとめる（ブラウザで試す用）。
// `npm run build:demo` は、それに作りものの裏側（src/demo/bridge.js）を足したプレビュー版（dist-demo/index.html）。
// 裏側はアプリより先に動く必要があるので、アプリのスクリプトより前に置く（モジュールは書いた順に動く）。
// Tauri は通常の `npm run build`（dist/）を使う。
const demoBridge = (): Plugin => ({
  name: "demo-bridge",
  transformIndexHtml: { order: "pre", handler: () => [{ tag: "script", attrs: { type: "module", src: "/src/demo/bridge.js" }, injectTo: "head-prepend" }] },
});

export default defineConfig(({ mode }) => {
  const single = mode === "single" || mode === "demo";
  return {
    plugins: [react(), tailwindcss(), ...(single ? [viteSingleFile()] : []), ...(mode === "demo" ? [demoBridge()] : [])],
    clearScreen: false,
    server: { port: 1420, strictPort: true },
    build: { outDir: mode === "demo" ? "dist-demo" : mode === "single" ? "dist-single" : "dist", target: "safari15" },
  };
});
