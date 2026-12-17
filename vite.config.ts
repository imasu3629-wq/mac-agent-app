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

// 1ファイルの HTML では、文字 U+FFFD（Markdown の部品が使う「�」）を \uFFFD と書く。
// 文字のままだと、壊れた文字と見分けがつかず、受け取りを断るサービスがある（中身の動きは同じ）。
const escapeReplacementChar = (): Plugin => ({
  name: "escape-replacement-char",
  enforce: "post",
  // 1ファイルにまとめる部品（これも最後に動く）のあとで直すので、並べる順は viteSingleFile() の後ろ
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type === "asset" && f.fileName.endsWith(".html") && typeof f.source === "string") f.source = f.source.replaceAll("\uFFFD", "\\uFFFD");
      }
    },
  },
});

export default defineConfig(({ mode }) => {
  const single = mode === "single" || mode === "demo";
  return {
    plugins: [react(), tailwindcss(), ...(single ? [viteSingleFile(), escapeReplacementChar()] : []), ...(mode === "demo" ? [demoBridge()] : [])],
    clearScreen: false,
    server: { port: 1420, strictPort: true },
    build: { outDir: mode === "demo" ? "dist-demo" : mode === "single" ? "dist-single" : "dist", target: "safari15" },
  };
});
