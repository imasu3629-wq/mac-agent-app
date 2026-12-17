// 動いている場所の判定
/** プレビュー版（`npm run build:demo`）か。AI の返事は src/demo/bridge.js が作る */
export const isDemo = import.meta.env.MODE === "demo";
/** AI とやりとりする裏側があるか（Mac アプリ、またはプレビュー版の作りものの裏側） */
export const hasBackend = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** Mac アプリ（Tauri）の中で動いているか。ブラウザで開いたときとプレビュー版は false（窓の形・ファイル・Finder など Mac だけのもの） */
export const isTauri = hasBackend && !isDemo;
/** Mac かどうか（ショートカットの表示を ⌘ にするか Ctrl にするか） */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** ショートカットの修飾キーの表示 */
export const MOD = isMac ? "⌘" : "Ctrl";
