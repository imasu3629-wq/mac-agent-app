import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronRight, Clock, Crown, Square, X } from "lucide-react";
import type { ApprovalAnswer, Part, ToolCall, ToolKind } from "../../lib/types";
import { statusName } from "../../lib/team";
import { cn } from "../../lib/utils";
import { ease, soft } from "../../lib/motion";
import { ThinkingLoader } from "./ThinkingLoader";
import { AgentPlan } from "./AgentPlan";
import { ToolCallCard } from "./ToolCallCard";
import { ToolGroup } from "./ToolGroup";
import { ApprovalCard } from "./ApprovalCard";
import { ResponseStream } from "./ResponseStream";
import { ProviderBadge } from "./ProviderBadge";

/*
 * 続けて行った「読む・探す・開く・考える」ツールは1行（ToolGroup）にまとめる。
 * ファイルの書き換え・コマンド・削除・移動は、変更点や結果を見せたいので1つずつ出す。
 */
type RenderItem = { type: "part"; part: Part } | { type: "group"; id: string; calls: ToolCall[] };
const LOUD = new Set<ToolKind>(["edit", "execute", "delete", "move"]);
const isQuiet = (p: Part): p is Extract<Part, { kind: "tool" }> =>
  p.kind === "tool" && !LOUD.has(p.call.kind as ToolKind) && !p.call.content?.some((c) => c.type !== "text");

function groupParts(parts: Part[]): RenderItem[] {
  const out: RenderItem[] = [];
  let run: Extract<Part, { kind: "tool" }>[] = [];
  const flush = () => {
    // 最初の1つと同じ key にして、2つ目が来たときに1行へなめらかにまとまるようにする
    if (run.length >= 2) out.push({ type: "group", id: run[0].id, calls: run.map((p) => p.call) });
    else run.forEach((p) => out.push({ type: "part", part: p }));
    run = [];
  };
  for (const p of parts) {
    if (isQuiet(p)) run.push(p);
    else { flush(); out.push({ type: "part", part: p }); }
  }
  flush();
  return out;
}

export function Fade({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ ...soft, filter: { duration: 0.35 } }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

type Answer = (id: string, a: ApprovalAnswer) => void;

/** 答えの部品を並べる。チームの作業カードの中でも同じものを使う */
export function PartList({ parts, onAnswer }: { parts: Part[]; onAnswer: Answer }) {
  return (
    <>
      {groupParts(parts).map((it) =>
        it.type === "group" ? (
          <Fade key={it.id}><ToolGroup calls={it.calls} /></Fade>
        ) : (
          <Fade key={it.part.id}>
            <PartView part={it.part} onAnswer={onAnswer} />
          </Fade>
        ),
      )}
    </>
  );
}

function PartView({ part, onAnswer }: { part: Part; onAnswer: Answer }) {
  switch (part.kind) {
    case "thinking": return <ThinkingLoader label={part.label} done={part.done} ms={part.ms} text={part.text} />;
    case "plan": return <AgentPlan steps={part.steps} />;
    case "tool": return <ToolCallCard call={part.call} />;
    case "approval": return <ApprovalCard approval={part.approval} onAnswer={(a) => onAnswer(part.id, a)} />;
    case "text": return <ResponseStream text={part.text} streaming={part.streaming} />;
    case "delegate": return <DelegateCard part={part} onAnswer={onAnswer} />;
  }
}

/** カードを閉じているときに見せる、答えの最初の1行 */
const firstLine = (parts: Part[]) => {
  const t = parts.filter((p) => p.kind === "text").map((p) => (p as { text: string }).text).join(" ");
  return t.replace(/[#*`>|_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
};

function StatusIcon({ status }: { status: Extract<Part, { kind: "delegate" }>["status"] }) {
  if (status === "running") return <span className="spinner" aria-hidden />;
  if (status === "done") return <Check className="size-4 text-ok" strokeWidth={2.6} />;
  if (status === "error") return <X className="size-4 text-bad" strokeWidth={2.6} />;
  if (status === "stopped") return <Square className="size-3 text-mute" />;
  return <Clock className="size-3.5 text-faint" />;
}

/**
 * チームの司令塔・サブエージェント1人分の作業カード。
 * 作業中は開いて中身（考え中・ツール・許可カード・答え）を見せ、終わると閉じて答えの1行目だけ見せる。
 * 許可を待っているときは、必ず開く。
 */
export function DelegateCard({ part, onAnswer }: { part: Extract<Part, { kind: "delegate" }>; onAnswer: Answer }) {
  const waitingApproval = part.parts.some((p) => p.kind === "approval" && p.approval.state === "waiting");
  const live = part.status === "running";
  const [open, setOpen] = useState(live);
  const touched = useRef(false);
  useEffect(() => { if (!touched.current) setOpen(live); }, [live]);
  useEffect(() => { if (waitingApproval) setOpen(true); }, [waitingApproval]);
  const preview = part.status === "error" ? part.error ?? "" : firstLine(part.parts);
  const lead = part.role === "lead";

  return (
    <div className={cn("glass rounded-[18px] text-[14px]", live && "ring-1 ring-accent/35", waitingApproval && "ring-2 ring-accent/60")}>
      <button
        type="button"
        onClick={() => { touched.current = true; setOpen((o) => !o); }}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-[18px] px-3 py-2.5 text-left"
      >
        <ProviderBadge provider={part.provider} size={30} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {lead && <Crown className="size-3.5 shrink-0 text-accent" aria-hidden />}
            <span className="shrink-0 text-[12px] font-semibold text-mute">{lead ? "司令塔" : "サブ"}</span>
            <span className="truncate text-[13px] font-semibold">{part.name}</span>
          </span>
          <span className="block truncate font-medium">{part.title}</span>
          {!open && (part.note || preview) && (
            <span className={cn("block truncate text-[12.5px]", part.note ? "shimmer" : part.status === "error" ? "text-bad" : "text-mute")}>{part.note ?? preview}</span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-mute">
          <StatusIcon status={part.status} />
          <span className="@max-[420px]:hidden">{statusName[part.status]}</span>
          <motion.span animate={{ rotate: open ? 90 : 0 }}><ChevronRight className="size-4" /></motion.span>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease }}
            className="overflow-hidden"
          >
            <div className="space-y-3 border-t border-line px-3.5 pt-3 pb-3.5">
              {part.task && (
                <p className="rounded-[12px] bg-hover px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-line text-mute">
                  <span className="font-semibold text-ink">任された作業：</span>{part.task}
                </p>
              )}
              {part.note && (
                <p className="flex items-center gap-2 text-[13px]"><span className="stream-dot !ml-0" aria-hidden /><span className="shimmer font-medium">{part.note}</span></p>
              )}
              <PartList parts={part.parts} onAnswer={onAnswer} />
              {part.status === "error" && part.error && <p className="text-[13px] text-bad">エラー: {part.error}</p>}
              {part.status === "waiting" && <p className="text-[13px] text-mute">前の作業が終わるのを待っています。</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
