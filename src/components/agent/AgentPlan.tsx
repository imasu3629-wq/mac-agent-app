import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, ListChecks } from "lucide-react";
import type { PlanStep } from "../../lib/types";
import { cn } from "../../lib/utils";
import { ease, soft } from "../../lib/motion";

function StepIcon({ status }: { status: PlanStep["status"] }) {
  return (
    <span className="relative grid size-5 shrink-0 place-items-center">
      <AnimatePresence mode="popLayout" initial={false}>
        {status === "done" ? (
          <motion.svg key="d" viewBox="0 0 20 20" className="size-5" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>
            <circle cx="10" cy="10" r="9" className="fill-ok" />
            <motion.path d="M6 10.4l2.6 2.6L14 7.6" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, ease, delay: 0.05 }} />
          </motion.svg>
        ) : status === "running" ? (
          <motion.span key="r" className="spinner" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} />
        ) : (
          <motion.span key="p" className={cn("size-[7px] rounded-full", status === "skipped" ? "bg-faint/50" : "bg-faint")} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ opacity: 0 }} />
        )}
      </AnimatePresence>
    </span>
  );
}

// エージェントの計画。進むとチェックが描かれ、全部終わると1行にたたまれる
export function AgentPlan({ steps }: { steps: PlanStep[] }) {
  const done = steps.filter((s) => s.status === "done").length;
  const finished = steps.every((s) => s.status === "done" || s.status === "skipped");
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(() => setOpen(false), 900);
    return () => clearTimeout(t);
  }, [finished]);

  return (
    <motion.section layout="position" className="glass sheen overflow-hidden rounded-[22px]" aria-label="計画">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left">
        <ListChecks className="size-4 text-accent" />
        <span className="flex-1 text-[14px] font-medium">{finished ? `${done}つの手順を終えました` : "計画"}</span>
        <span className="font-mono text-[12px] text-mute tabular-nums">{done}/{steps.length}</span>
        <motion.span animate={{ rotate: open ? 90 : 0 }} className="text-mute"><ChevronRight className="size-4" /></motion.span>
      </button>
      <div className="mx-4 h-1 overflow-hidden rounded-full bg-hover">
        <motion.div className="h-full rounded-full bg-gradient-to-r from-accent-2 to-accent" initial={false} animate={{ width: `${(done / steps.length) * 100}%` }} transition={soft} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease }}
            className="overflow-hidden"
          >
            <div className="space-y-1 px-4 pt-3 pb-3.5">
              {steps.map((s, i) => (
                <motion.li
                  key={s.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ ...soft, delay: i * 0.06 }}
                  className="flex min-h-7 items-center gap-3 text-[14px]"
                >
                  <StepIcon status={s.status} />
                  <span className={cn("transition-colors duration-300", s.status === "running" && "shimmer font-medium", s.status === "pending" && "text-mute", s.status === "skipped" && "text-faint line-through")}>
                    {s.title}
                  </span>
                </motion.li>
              ))}
            </div>
          </motion.ol>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
