import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessagesSquare, PanelLeft, RotateCcw } from "lucide-react";
import { CHAT_WIDTH, SIDE_WIDTH, updateSettings, useSettings } from "../../lib/settings";
import { spring } from "../../lib/motion";

// レイアウトの調整。下に操作の板を出し、後ろの本物の画面に、会話の欄と左のタブの幅を点線で見せる（変えるとすぐ反映される）
export function LayoutEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { chatWidth, sideWidth } = useSettings();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    document.documentElement.classList.add("layout-editing");
    const t = setTimeout(() => panel.current?.querySelector<HTMLInputElement>("input")?.focus(), 60);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close.current(); } };
    document.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      document.documentElement.classList.remove("layout-editing");
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const changed = chatWidth !== CHAT_WIDTH.base || sideWidth !== SIDE_WIDTH.base;
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panel}
          key="layout"
          role="dialog"
          aria-label="レイアウトのカスタマイズ"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.97 }}
          transition={spring}
          className="glass-strong sheen absolute bottom-4 left-1/2 z-[75] w-[min(560px,calc(100%-24px))] -translate-x-1/2 rounded-[22px] p-4"
        >
          <div className="mb-3 flex items-center gap-2">
            <h2 className="flex-1 text-[15px] font-semibold">レイアウトのカスタマイズ</h2>
            <AnimatePresence initial={false}>
              {changed && (
                <motion.button
                  key="reset"
                  type="button"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  onClick={() => updateSettings({ chatWidth: CHAT_WIDTH.base, sideWidth: SIDE_WIDTH.base })}
                  className="flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-accent hover:bg-hover"
                >
                  <RotateCcw className="size-3.5" />標準に戻す
                </motion.button>
              )}
            </AnimatePresence>
            <button type="button" onClick={onClose} className="min-h-8 rounded-full bg-accent px-4 text-[13px] font-semibold text-white">完了</button>
          </div>
          <p className="mb-3 text-[12px] leading-snug text-mute">後ろの画面がそのままプレビューです。点線のところが変わります。左のタブの幅は、ふだんもタブと会話の間をドラッグして変えられます。</p>
          <Slider
            icon={MessagesSquare}
            label="会話の欄の幅"
            value={chatWidth}
            range={CHAT_WIDTH}
            onChange={(v) => updateSettings({ chatWidth: v })}
          />
          <Slider
            icon={PanelLeft}
            label="左のタブの幅"
            value={sideWidth}
            range={SIDE_WIDTH}
            onChange={(v) => updateSettings({ sideWidth: v })}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Slider({ icon: Icon, label, value, range, onChange }: {
  icon: typeof PanelLeft;
  label: string;
  value: number;
  range: { min: number; max: number; step: number; base: number };
  onChange: (v: number) => void;
}) {
  const t = (value - range.min) / (range.max - range.min);
  return (
    <div className="flex items-center gap-3 rounded-[14px] bg-hover px-3 py-2.5 not-last:mb-2">
      <Icon className="size-4 shrink-0 text-accent" aria-hidden />
      <span className="w-[7.5em] shrink-0 text-[13.5px] font-medium">{label}</span>
      <input
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        aria-valuetext={`${value} ピクセル`}
        className="range block min-w-0 flex-1 cursor-default"
        style={{ ["--t" as string]: t }}
      />
      <span className="w-[4.2em] shrink-0 text-right text-[13px] font-medium tabular-nums">{value}px</span>
    </div>
  );
}
