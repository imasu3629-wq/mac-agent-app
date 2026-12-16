import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";

type Pos = { left: number; top?: number; bottom?: number; maxHeight: number; origin: string };
const GAP = 8;
const EDGE = 10;

/**
 * 小さなメニュー。ボタン（anchor）の上か下に開き、外を押すか esc で閉じる。
 * 一覧の中など、はみ出すと切れてしまう場所でも使えるよう、画面のいちばん上の層に出す
 */
export function Popover({ anchor, open, onClose, side = "top", align = "start", width = 260, label, className, children }: {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
  width?: number;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const w = Math.min(width, window.innerWidth - EDGE * 2);
    const left = Math.min(Math.max(EDGE, align === "start" ? r.left : r.right - w), window.innerWidth - w - EDGE);
    const above = r.top - GAP - EDGE, below = window.innerHeight - r.bottom - GAP - EDGE;
    // 選んだ側の空きが足りず、反対側の方が広いときは反対に開く
    const up = side === "top" ? above >= 220 || above >= below : below < 220 && above > below;
    setPos(up
      ? { left, bottom: window.innerHeight - r.top + GAP, maxHeight: above, origin: `bottom ${align === "start" ? "left" : "right"}` }
      : { left, top: r.bottom + GAP, maxHeight: below, origin: `top ${align === "start" ? "left" : "right"}` });
  }, [open, anchor, side, align, width]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !anchor.current?.contains(t)) close.current();
    };
    // esc はメニューを閉じるだけにする（許可カードの「やめる」や設定の画面に届かないよう、先に受け取って止める）
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close.current(); } };
    const onResize = () => close.current();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, anchor]);

  return createPortal(
    <AnimatePresence>
      {open && pos && (
        <motion.div
          ref={menu}
          role="menu"
          aria-label={label}
          initial={{ opacity: 0, scale: 0.94, y: pos.top != null ? -4 : 4, filter: "blur(4px)" }}
          animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
          transition={spring}
          style={{ position: "fixed", left: pos.left, top: pos.top, bottom: pos.bottom, width: Math.min(width, window.innerWidth - EDGE * 2), maxHeight: pos.maxHeight, transformOrigin: pos.origin }}
          className={cn("glass-menu scroll-soft z-[80] overflow-y-auto rounded-[14px] p-1.5 text-ink", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function MenuItem({ icon: Icon, label, description, onClick, danger, checked, disabled }: {
  icon?: typeof Check;
  label: string;
  description?: string;
  onClick: () => void;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13.5px] transition-colors hover:bg-hover disabled:opacity-40",
        danger && "text-bad",
      )}
    >
      {Icon && <Icon className="mt-[3px] size-4 shrink-0 opacity-80" />}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {description && <span className={cn("block text-[12px] leading-snug", danger ? "text-bad/80" : "text-mute")}>{description}</span>}
      </span>
      {checked && <Check className="mt-[3px] size-4 shrink-0 text-accent" />}
    </button>
  );
}

export const MenuLabel = ({ children }: { children: ReactNode }) => <p className="px-2.5 pt-1.5 pb-1 text-[11.5px] font-semibold text-faint">{children}</p>;
export const MenuSeparator = () => <div className="my-1 border-t border-line" role="separator" />;
