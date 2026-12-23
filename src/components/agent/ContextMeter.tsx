import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Usage } from "../../lib/tokens";
import type { Usage as RealUsage } from "../../lib/types";
import { formatTokens } from "../../lib/tokens";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";

/** 使った割合で色を変える：7割まではアクセントカラー、9割までは注意、それより上は赤 */
const tone = (r: number) => (r >= 0.9 ? "var(--bad)" : r >= 0.7 ? "var(--warn)" : "var(--accent)");

// コンテキストメーター。AI が一度に覚えていられる量のうち、この会話でどれだけ使ったかを輪で見せる。
// 押すと（マウスを乗せても）内訳が上に開く
export function ContextMeter({ usage, limit: estimateLimit, real }: { usage: Usage; limit: number; real?: RealUsage }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  // 本物の AI から実際の値が届いていれば、そちらを使う
  const used = real ? real.used : usage.total;
  const limit = real ? real.size : estimateLimit;
  const ratio = Math.min(1, used / Math.max(1, limit));
  const pct = Math.round(ratio * 100);
  const color = tone(ratio);
  const R = 7, C = 2 * Math.PI * R;

  useEffect(() => {
    if (!pinned) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { setPinned(false); setOpen(false); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setPinned(false); setOpen(false); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [pinned]);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const rows = [
    { label: "指示とツールの説明", value: usage.base },
    { label: "会話", value: usage.chat },
    { label: "ツールの結果", value: usage.tools },
  ];

  return (
    <div
      ref={ref}
      className="relative shrink-0"
      onPointerEnter={(e) => { if (e.pointerType === "mouse" && !pinned) { window.clearTimeout(hoverTimer.current); hoverTimer.current = window.setTimeout(() => setOpen(true), 350); } }}
      onPointerLeave={() => { window.clearTimeout(hoverTimer.current); if (!pinned) setOpen(false); }}
    >
      <button
        type="button"
        onClick={() => { const next = !pinned; setPinned(next); setOpen(next); }}
        aria-expanded={open}
        aria-label={`コンテキスト ${pct}% 使用（${real ? "" : "約 "}${formatTokens(used)} / ${formatTokens(limit)} トークン）`}
        className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[12.5px] font-medium text-mute tabular-nums transition-colors hover:bg-hover hover:text-ink @max-[440px]:w-9 @max-[440px]:justify-center @max-[440px]:px-0"
      >
        <svg viewBox="0 0 18 18" className="size-[18px] -rotate-90" aria-hidden>
          <circle cx="9" cy="9" r={R} fill="none" strokeWidth="2.2" className="stroke-[color-mix(in_srgb,var(--ink)_12%,transparent)]" />
          <motion.circle
            cx="9" cy="9" r={R} fill="none" strokeWidth="2.2" strokeLinecap="round"
            stroke={color}
            strokeDasharray={C}
            initial={false}
            animate={{ strokeDashoffset: C * (1 - Math.max(ratio, 0.02)) }}
            transition={spring}
          />
        </svg>
        {/* 入力欄が狭いときは輪だけの丸いボタンにする（数字は押すと出る内訳で見られる） */}
        <span className="@max-[440px]:hidden">{pct}%</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="コンテキストの内訳"
            initial={{ opacity: 0, scale: 0.94, y: 6, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: 4, filter: "blur(4px)", transition: { duration: 0.14 } }}
            transition={spring}
            style={{ transformOrigin: "bottom left" }}
            className="glass-menu absolute bottom-full left-0 z-40 mb-2 w-[272px] max-w-[calc(100vw-24px)] rounded-[18px] p-3.5"
          >
            <div className="flex items-baseline">
              <span className="flex-1 text-[13.5px] font-semibold">コンテキスト</span>
              <span className="text-[13.5px] font-semibold tabular-nums" style={{ color }}>{pct}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]">
              <motion.div className="h-full rounded-full" style={{ background: color }} initial={false} animate={{ width: `${Math.max(ratio * 100, 1.5)}%` }} transition={spring} />
            </div>
            <p className="mt-1.5 text-[12px] text-mute tabular-nums">{real ? "" : "約 "}{formatTokens(used)} / {formatTokens(limit)} トークン{real ? "（AI から届いた実際の値）" : ""}</p>
            {!real && (
              <ul className="mt-2.5 space-y-1 border-t border-line pt-2.5">
                {rows.map((row) => (
                  <li key={row.label} className="flex items-center gap-2 text-[12.5px]">
                    <span className="flex-1 text-mute">{row.label}</span>
                    <span className="tabular-nums">{formatTokens(row.value)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className={cn("mt-2.5 text-[11.5px] leading-snug", ratio >= 0.7 ? "text-warn" : "text-faint")}>
              {ratio >= 0.7 ? "そろそろいっぱいです。古い内容から忘れやすくなるので、新しい会話を始めるとすっきりします。" : real ? "いっぱいになると古い内容から忘れやすくなります。新しい会話を始めるとリセットされます。" : "目安です。いっぱいになると古い内容から忘れやすくなります。新しい会話を始めるとリセットされます。"}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
