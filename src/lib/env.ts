// 動いている場所の判定
/** Mac アプリ（Tauri）の中で動いているか。ブラウザで開いたときは false */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** Mac かどうか（ショートカットの表示を ⌘ にするか Ctrl にするか） */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** ショートカットの修飾キーの表示 */
export const MOD = isMac ? "⌘" : "Ctrl";
