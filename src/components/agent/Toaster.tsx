import { GlassToaster } from "../liquid-glass/glass-toast";

// 右上に積み重なるお知らせ（Liquid Glass）。届くときにページが少しそちらへ寄り、離れるときに波が広がる。
// 重なったお知らせを押すと一覧に開く。横へはらうと消える。マウスを乗せている間は消えない。
// 出すのは src/lib/notify.ts の notify()
export function Toaster() {
  return <GlassToaster title="お知らせ" aria-label="お知らせ" labels={{ less: "たたむ", clear: "すべて消す" }} />;
}
