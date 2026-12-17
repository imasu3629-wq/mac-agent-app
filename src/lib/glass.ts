// Liquid Glass（src/components/liquid-glass）の部品に渡す値。
// スイッチとチェックの色は CSS 変数では渡せないので、いまのアクセントカラーを色の値で渡す。
import { useSyncExternalStore } from "react";
import { THEMES } from "./themes";
import { useSettings } from "./settings";

/** いまの見た目（light / dark）。src/lib/themes.ts が <html data-theme> に書く */
const subscribe = (fn: () => void) => {
  const o = new MutationObserver(fn);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
const read = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export const useResolvedTheme = () => useSyncExternalStore(subscribe, read, () => "light" as const);

/** いまのアクセントカラー（#rrggbb） */
export function useAccentHex(): string {
  const { color } = useSettings();
  const theme = useResolvedTheme();
  const t = THEMES.find((x) => x.id === color) ?? THEMES[0];
  return t.accent[theme === "dark" ? 1 : 0];
}
