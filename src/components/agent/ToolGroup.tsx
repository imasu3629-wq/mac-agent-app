import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import type { ToolCall, ToolKind } from "../../lib/types";
import { ToolCallCard, toolIcon } from "./ToolCallCard";
import { ease } from "../../lib/motion";

const count = (n: number) => (n < 10 ? `${n}つ` : `${n}個`);
/** 種類ごとの言い方。つないで「ファイルを3つ読み、1回検索しました」にする */
const VERB: Partial<Record<ToolKind | "other", (n: number) => string>> = {
  read: (n) => `ファイルを${count(n)}読み`,
  search: (n) => `${n}回検索し`,
  fetch: (n) => `${n}ページを開き`,
  think: (n) => `${n}回考え`,
  other: (n) => `${count(n)}の操作をし`,
};

export function summarize(calls: ToolCall[]) {
  const by = new Map<string, number>();
  for (const c of calls) {
    const k = c.kind && VERB[c.kind] ? c.kind : "other";
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  return [...by].map(([k, n]) => VERB[k as ToolKind]!(n)).join("、") + "ました";
}

// 続けて行った「読む・探す」などのツールを1行にまとめる。押すと1つずつ見られる
export function ToolGroup({ calls }: { calls: ToolCall[] }) {
  const [open, setOpen] = useState(false);
  const running = calls.find((c) => c.status === "running");
  const failed = calls.filter((c) => c.status === "error" || c.status === "denied").length;
  const ms = calls.reduce((s, c) => s + (c.ms ?? 0), 0);
  // 違う種類のアイコンを3つまで重ねて見せる
  const icons = [...new Map(calls.map((c) => [toolIcon(c), c])).keys()].slice(0, 3);

  return (
    <div className="text-[14px]">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="glass sheen group flex min-h-9 max-w-full items-center gap-2 rounded-full py-1 pr-3 pl-1 text-left text-mute transition-colors hover:text-ink">
        <span className="flex shrink-0 -space-x-2">
          {icons.map((Icon, i) => (
            <span key={i} className="grid size-7 place-items-center rounded-full bg-[color-mix(in_srgb,var(--accent)_12%,var(--bg))] text-accent ring-2 ring-[var(--bg)]" style={{ zIndex: 3 - i }}>
              <Icon className="size-[14px]" />
            </span>
          ))}
        </span>
        <span className={running ? "shimmer truncate font-medium" : "truncate font-medium"}>{running ? `${running.label}…` : summarize(calls)}</span>
        <span className="shrink-0 rounded-full bg-hover px-1.5 text-[11.5px] font-medium tabular-nums">{calls.length}</span>
        {failed > 0 && <span className="shrink-0 text-[12px] text-bad">{failed}件 失敗</span>}
        {!running && ms > 0 && <span className="shrink-0 text-[12px] text-faint tabular-nums">{(ms / 1000).toFixed(1)}秒</span>}
        <motion.span animate={{ rotate: open ? 90 : 0 }} className="shrink-0 opacity-60 group-hover:opacity-100"><ChevronRight className="size-3.5" /></motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
            <div className="mt-1.5 ml-4 space-y-1.5 border-l-2 border-line pb-1 pl-4">
              {calls.map((c) => <ToolCallCard key={c.id} call={c} />)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
