import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Hand, ShieldAlert, ShieldCheck, ShieldQuestion, X } from "lucide-react";
import type { Approval, ApprovalAnswer } from "../../lib/types";
import { MOD } from "../../lib/env";
import { cn } from "../../lib/utils";
import { snappy, spring } from "../../lib/motion";
import { DiffView } from "./DiffView";
import { TerminalView } from "./TerminalView";

const RISK = {
  low: { label: "影響は小さい", cls: "text-ok", Icon: ShieldCheck },
  medium: { label: "元に戻せる", cls: "text-warn", Icon: ShieldQuestion },
  high: { label: "取り消せない", cls: "text-bad", Icon: ShieldAlert },
};

const DONE: Record<Approval["state"], string> = { waiting: "答えを待っています", approved: "許可しました", always: "許可しました（次からは確認しません）", denied: "やめました" };

// 危ない操作の前で止まるカード。実際に起きること（コマンドや変更点）を見せる。
// ⌘⏎ で許可、esc でやめる。答えると小さくたたまれる
export function ApprovalCard({ approval, onAnswer }: { approval: Approval; onAnswer: (a: ApprovalAnswer) => void }) {
  const r = RISK[approval.risk];
  const waiting = approval.state === "waiting";
  const [always, setAlways] = useState(false);
  const answer = useRef(onAnswer);
  answer.current = onAnswer;
  const alwaysRef = useRef(always);
  alwaysRef.current = always;

  // 待っている間だけキーボードで答えられる（設定画面やメニューが開いているときの esc はそちらが先に受け取る）
  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); answer.current(alwaysRef.current ? "always" : "once"); }
      else if (e.key === "Escape") { e.preventDefault(); answer.current(false); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [waiting]);

  const p = approval.preview;
  return (
    <motion.section layout transition={spring} aria-label="許可の確認" className={cn("glass sheen overflow-hidden rounded-[22px]", waiting && "glow")}>
      <AnimatePresence mode="popLayout" initial={false}>
        {waiting ? (
          <motion.div key="ask" exit={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }} transition={{ duration: 0.18 }} className="p-4">
            <div className="mb-2 flex items-center gap-2 text-[12.5px]">
              <motion.span initial={{ rotate: -20 }} animate={{ rotate: [-20, 14, -8, 0] }} transition={{ duration: 0.7 }}>
                <Hand className="size-4 text-accent" />
              </motion.span>
              <span className="font-medium text-accent">許可が必要です</span>
              <span className={cn("ml-auto flex items-center gap-1", r.cls)}><r.Icon className="size-3.5" />{r.label}</span>
            </div>
            <h3 className="mb-1 text-[16px] leading-snug font-semibold">{approval.title}</h3>
            <p className="mb-3 whitespace-pre-line text-[14px] text-mute">{approval.detail}</p>
            {p && (
              <div className="mb-3">
                {p.type === "command" ? <TerminalView command={p.command} />
                : p.type === "diff" ? <DiffView path={p.path} oldText={p.oldText} newText={p.newText} maxLines={10} />
                : <pre className="scroll-soft max-h-48 overflow-auto rounded-[14px] bg-bg/70 px-3 py-2 font-sans text-[13.5px] leading-6 whitespace-pre-wrap shadow-[0_0_0_0.5px_var(--line)]">{p.text}</pre>}
              </div>
            )}
            {approval.allowAlways && (
              <label className="mb-3 flex items-center gap-2 px-0.5 text-[13.5px] text-mute select-none">
                <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                次からは同じ操作を確認しない
              </label>
            )}
            <div className="flex gap-2">
              <motion.button whileTap={{ scale: 0.96 }} transition={snappy} type="button" onClick={() => onAnswer(false)} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-hover px-4 text-[14.5px] font-medium hover:bg-active">
                やめる<kbd className="rounded-[5px] bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] px-1.5 font-mono text-[11px] font-medium text-mute">esc</kbd>
              </motion.button>
              <motion.button whileTap={{ scale: 0.96 }} transition={snappy} type="button" onClick={() => onAnswer(always ? "always" : "once")} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[color-mix(in_srgb,var(--accent)_75%,white)] to-accent px-4 text-[14.5px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_6px_16px_-6px_var(--accent)] hover:brightness-105">
                許可する<kbd className="rounded-[5px] bg-white/20 px-1.5 font-mono text-[11px] font-medium">{MOD}⏎</kbd>
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="done" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex min-h-11 items-center gap-2.5 px-4 text-[14px]">
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...snappy, delay: 0.08 }} className={cn("grid size-5 shrink-0 place-items-center rounded-full", approval.state === "denied" ? "bg-faint" : "bg-ok")}>
              {approval.state === "denied" ? <X className="size-3 text-white" strokeWidth={3.5} /> : <Check className="size-3 text-white" strokeWidth={3.5} />}
            </motion.span>
            <span className="truncate"><span className="font-medium">{DONE[approval.state]}</span><span className="text-mute"> · {approval.title}</span></span>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
