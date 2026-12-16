import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

// ボタンの名前とショートカットを出す小さな黒い札。
// マウスを少し止めると出て、キーボードで選んだときはすぐ出る。押したら消える
export function Tooltip({ label, keys, side = "bottom", children }: {
  label: string;
  /** 例: ["⌘", "N"] */
  keys?: string[];
  /** 出す向き。はみ出すときは自動で反対側に出す */
  side?: "top" | "bottom";
  children: ReactNode;
}) {
  const trigger = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [anchor, setAnchor] = useState<{ x: number; top: number; bottom: number } | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; side: "top" | "bottom" } | null>(null);
  const id = useId();

  const show = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = trigger.current?.getBoundingClientRect();
      if (r && r.width) setAnchor({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
    }, delay);
  };
  const hide = () => { window.clearTimeout(timer.current); setAnchor(null); setPos(null); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // スクロールやウィンドウの大きさが変わったら消す（位置がずれるため）
  useEffect(() => {
    if (!anchor) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => { window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide); };
  }, [anchor]);

  // 札の大きさを測ってから、画面からはみ出さない位置に置く
  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    const w = tip.current.offsetWidth, h = tip.current.offsetHeight, gap = 8, pad = 8;
    let s = side;
    if (s === "bottom" && anchor.bottom + gap + h > innerHeight - pad) s = "top";
    else if (s === "top" && anchor.top - gap - h < pad) s = "bottom";
    const left = Math.min(Math.max(anchor.x - w / 2, pad), innerWidth - w - pad);
    setPos({ left, top: s === "bottom" ? anchor.bottom + gap : anchor.top - gap - h, side: s });
  }, [anchor, side]);

  return (
    <>
      <span
        ref={trigger}
        className="inline-flex"
        aria-describedby={anchor ? id : undefined}
        onPointerEnter={(e) => e.pointerType === "mouse" && show(450)}
        onPointerLeave={hide}
        onPointerDown={hide}
        onFocus={(e) => { if ((e.target as HTMLElement).matches?.(":focus-visible")) show(0); }}
        onBlur={hide}
        // 札が出ているときの esc は札を消すだけ（許可カードの「やめる」まで届かないようにする）
        onKeyDown={(e) => { if (e.key === "Escape" && anchor) { e.stopPropagation(); hide(); } }}
      >
        {children}
      </span>
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {anchor && (
            <motion.div
              ref={tip}
              id={id}
              role="tooltip"
              initial={{ opacity: 0, scale: 0.94, y: (pos?.side ?? side) === "bottom" ? -3 : 3 }}
              animate={{ opacity: pos ? 1 : 0, scale: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.14 }}
              style={{ position: "fixed", left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
              className="pointer-events-none z-[100] flex items-center gap-1.5 rounded-[8px] bg-[light-dark(rgba(28,28,30,.92),rgba(245,245,247,.95))] px-2 py-1 text-[12px] leading-4 font-medium whitespace-nowrap text-[light-dark(#fff,#1d1d1f)] shadow-[0_4px_14px_-4px_rgba(0,0,0,.35)]"
            >
              {label}
              {keys && keys.length > 0 && (
                <span className="flex gap-0.5" aria-label={`ショートカット ${keys.join(" ")}`}>
                  {keys.map((k) => (
                    <kbd key={k} className="min-w-4 rounded-[4px] bg-[light-dark(rgba(255,255,255,.18),rgba(0,0,0,.08))] px-1 text-center font-mono text-[11px] leading-4 font-medium">{k}</kbd>
                  ))}
                </span>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
