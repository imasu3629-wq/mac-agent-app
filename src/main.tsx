import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// 色と画面の大きさを、最初の描画の前にあてる（ちらつき防止）
import "./lib/settings";
import App from "./App";
import "./index.css";
import { isDemo } from "./lib/env";
import { notify } from "./lib/notify";
import { setGlassTempo } from "./components/liquid-glass/engine";

// ガラスの部品（メニュー・お知らせ・スイッチなど）は、ぜんぶ速い動き（quick：250ms で開き 200ms で閉じる。動きの形は同じ）
setGlassTempo("quick");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// プレビュー版は、最初に作りものの返事であることを知らせる
if (isDemo) setTimeout(() => notify({ kind: "info", title: "プレビュー版です", detail: "AI の返事は作りものです。本物の AI・キー・ファイルにはさわりません。", ms: 9000 }), 900);
