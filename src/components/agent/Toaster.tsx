import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { dismiss, useToasts, type Toast } from "../../lib/notify";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";

const ICON = {
  info: { Icon: Info, cls: "text-accent" },
  success: { Icon: CircleCheck, cls: "text-ok" },
  error: { Icon: CircleAlert, cls: "text-bad" },
};

// 右上（設定ボタンの下）に積み重なるお知らせ。マウスを乗せている間は消えない
export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none absolute top-[calc(var(--head-h)+4px)] right-3 z-[65] flex w-[min(360px,calc(100%-24px))] flex-col items-end gap-2" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => <ToastCard key={t.id} toast={t} />)}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  const { Icon, cls } = ICON[toast.kind];
  const timer = useRef<number | undefined>(undefined);
  const start = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => dismiss(toast.id), toast.ms); };
  const stop = () => window.clearTimeout(timer.current);
  // 出たときに一度だけ時間を計り始める（ほかのお知らせが増えても計り直さない）
  useEffect(() => { start(); return stop; }, []);

  return (
    <motion.div
      layout
      role={toast.kind === "error" ? "alert" : "status"}
      initial={{ opacity: 0, y: -10, scale: 0.96, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, x: 24, scale: 0.96, transition: { duration: 0.18 } }}
      transition={spring}
      onPointerEnter={stop}
      onPointerLeave={start}
      className="glass-strong sheen pointer-events-auto flex w-full items-start gap-2.5 rounded-[18px] py-2.5 pr-2 pl-3"
    >
      <Icon className={cn("mt-0.5 size-[18px] shrink-0", cls)} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-snug font-medium">{toast.title}</p>
        {toast.detail && <p className="mt-0.5 text-[12.5px] leading-snug break-words text-mute">{toast.detail}</p>}
      </div>
      {toast.action && (
        <button type="button" onClick={() => { toast.action!.run(); dismiss(toast.id); }} className="shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold text-accent hover:bg-hover">
          {toast.action.label}
        </button>
      )}
      <button type="button" onClick={() => dismiss(toast.id)} className="grid size-7 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink" aria-label="お知らせを閉じる">
        <X className="size-3.5" />
      </button>
    </motion.div>
  );
}
