import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { ease } from "../../lib/motion";

// 考え中：虹色の玉と光が流れる文字。終わると「◯秒 考えました」になり、タップで中身が開く
export function ThinkingLoader({ label, done, ms, text }: { label: string; done: boolean; ms?: number; /** 本物の AI が考えた中身 */ text?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-[14px]">
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <motion.button
            key="done"
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="group flex min-h-8 items-center gap-1 text-mute hover:text-ink"
          >
            {((ms ?? 0) / 1000).toFixed(1)}秒 考えました
            <motion.span animate={{ rotate: open ? 90 : 0 }}><ChevronRight className="size-4" /></motion.span>
          </motion.button>
        ) : (
          <motion.div key="live" exit={{ opacity: 0, y: -4, filter: "blur(4px)" }} transition={{ duration: 0.2 }} className="flex min-h-8 items-center gap-2.5">
            <span className="orb size-4 shrink-0" aria-hidden />
            <span className="shimmer font-medium">{label}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {open && done && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease }}
            className="overflow-hidden"
          >
            <p className="scroll-soft mt-1 max-h-72 overflow-y-auto border-l-2 border-line pl-3 text-[13.5px] whitespace-pre-line text-mute">{text?.trim() || `${label}。必要な手順を並べ、危ない操作の前では止まることにしました。`}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
