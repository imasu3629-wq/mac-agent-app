import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { ProviderBadge } from "./ProviderBadge";
import type { Model } from "../../lib/types";
import { spring } from "../../lib/motion";
import { formatTokens } from "../../lib/tokens";

/** 説明に、覚えていられる量を添える */
const noteOf = (m: Model) => `${m.note} · ${formatTokens(m.contextWindow)}`;

// 入力欄の「＋」の横にあるモデル選択。メニューは上へふわっと広がる
export function ModelPicker({ models, value, onChange, onAddProvider }: { models: Model[]; value: string; onChange: (id: string) => void; /** 「プロバイダーを追加」を開く */ onAddProvider?: () => void }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  // メニューが入りきる高さ（ボタンより上の空き）。足りないときは中でスクロールする
  const [room, setRoom] = useState<number | undefined>(undefined);
  const ref = useRef<HTMLDivElement>(null);
  const cur = models.find((m) => m.id === value) ?? models[0] ?? { id: "", name: "AI を選ぶ", note: "", contextWindow: 0 };
  const toggle = () => {
    if (!open && ref.current) setRoom(Math.max(160, ref.current.getBoundingClientRect().top - 16));
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    // esc はメニューを閉じるだけにする（許可カードの「やめる」に届かないよう、先に受け取って止める）
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [open]);

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`モデルを選ぶ（いまは ${cur.name}）`}
        className="flex h-9 max-w-[min(200px,100%)] min-w-0 items-center gap-1 rounded-full px-2.5 text-[13.5px] font-medium text-mute transition-colors hover:bg-hover hover:text-ink"
      >
        {cur.id && <ProviderBadge provider={cur.team ? "team" : cur.id} size={18} className="mr-0.5" />}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={cur.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="truncate">
            {cur.name}
          </motion.span>
        </AnimatePresence>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="shrink-0"><ChevronDown className="size-4" /></motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label="モデル"
            initial={{ opacity: 0, scale: 0.92, y: 6, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: 4, filter: "blur(4px)", transition: { duration: 0.15 } }}
            transition={spring}
            style={{ transformOrigin: "bottom left", maxHeight: room }}
            onMouseLeave={() => setHover(null)}
            className="glass-menu scroll-soft absolute bottom-full left-0 z-40 mb-2 w-[19rem] max-w-[calc(100vw-24px)] overflow-y-auto rounded-[16px] p-1.5"
          >
            {models.map((m, i) => (
              <motion.li key={m.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.03 * i }}>
                {/* 見出し（この Mac の AI / API キーで使う AI） */}
                {m.group && m.group !== models[i - 1]?.group && (
                  <p className={`px-3 pb-0.5 text-[11.5px] font-semibold text-faint ${i ? "mt-1.5 border-t border-line pt-2" : "pt-1"}`}>{m.group}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={m.id === value}
                  onMouseEnter={() => setHover(m.id)}
                  onClick={() => { onChange(m.id); setOpen(false); }}
                  className={`relative flex min-h-12 w-full items-center gap-3 rounded-[10px] px-3 py-1.5 text-left transition-colors ${hover === m.id ? "text-white" : ""}`}
                >
                  {hover === m.id && <motion.span layoutId="model-hover" transition={spring} className="absolute inset-0 rounded-[10px] bg-accent" />}
                  <ProviderBadge provider={m.team ? "team" : m.id} size={28} className="relative" />
                  <span className="relative min-w-0 flex-1">
                    <span className="block text-[14px] font-medium">{m.name}</span>
                    {/* 説明は1行に収める。入りきらないときは「…」にして、マウスを乗せると全部見える */}
                    <span title={noteOf(m)} className={`block truncate text-[12px] ${hover === m.id ? "text-white/80" : "text-mute"}`}>{noteOf(m)}</span>
                  </span>
                  {m.id === value && <Check className="relative size-4 shrink-0" />}
                </button>
              </motion.li>
            ))}
            {onAddProvider && (
              <li className="mt-1.5 border-t border-line pt-1.5">
                <button type="button" onClick={() => { setOpen(false); onAddProvider(); }} className="flex min-h-10 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[14px] font-medium text-accent hover:bg-hover">
                  <span className="grid size-7 place-items-center rounded-[28%] bg-accent/12"><Plus className="size-4" /></span>
                  プロバイダーを追加…
                </button>
              </li>
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
