import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Brain, Check, ChevronRight, FilePen, FileText, FolderInput, FolderOpen, Globe, Mail, Search, SquareTerminal, Trash2, Wrench, X } from "lucide-react";
import type { ToolCall, ToolKind } from "../../lib/types";
import { diffLines } from "../../lib/diff";
import { DiffView } from "./DiffView";
import { TerminalView } from "./TerminalView";
import { ease } from "../../lib/motion";

export const KIND_ICON: Record<ToolKind, typeof Wrench> = {
  read: FileText, edit: FilePen, delete: Trash2, move: FolderInput, search: Search,
  execute: SquareTerminal, think: Brain, fetch: Globe, other: Wrench,
};
// 以前の版の会話に残っているツール名（種類がわからないため、名前から決める）
const NAME_ICON: Record<string, typeof Wrench> = {
  web_search: Globe, read_page: Globe, list_dir: FolderOpen, move_files: FolderOpen,
  write_file: FileText, classify: FileText, search_mail: Mail, draft: Mail, send_mail: Mail,
};
export const toolIcon = (c: ToolCall) => (c.kind ? KIND_ICON[c.kind] : NAME_ICON[c.name]) ?? Wrench;

const baseName = (p: string) => p.split("/").filter(Boolean).pop() ?? p;
/** 変更点やコマンドの結果など、開いて見せたい中身があるか */
const hasRich = (c: ToolCall) => !!c.content?.some((x) => x.type === "diff" || x.type === "terminal");
/**
 * 自分から開いて見せるか。コマンドの結果は実行中から見せる（少しずつ出てくるので）。
 * 変更点は終わってから（許可を待っている間は、許可カードの方で見せる）。
 */
const autoOpen = (c: ToolCall) => !!c.content?.some((x) => x.type === "terminal" || (x.type === "diff" && c.status !== "running"));

// ツール実行を1行で見せる。押すとなめらかに開く。
// ファイルの変更点（diff）とコマンドの結果（terminal）は、終わると自動で開いて見せる
export function ToolCallCard({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(() => autoOpen(call));
  const touched = useRef(false);
  const rich = hasRich(call);
  const shouldOpen = autoOpen(call);
  useEffect(() => { if (shouldOpen && !touched.current) setOpen(true); }, [shouldOpen]);

  const Icon = toolIcon(call);
  const running = call.status === "running";
  const loc = call.locations?.[0]?.path;
  // 変更した行の数（見出しの右に +3 −1 のように出す）
  const counts = useMemo(() => {
    const diffs = call.content?.filter((c) => c.type === "diff") ?? [];
    if (!diffs.length) return null;
    return diffs.reduce((s, d) => { const r = diffLines(d.oldText, d.newText); return { a: s.a + r.added, r: s.r + r.removed }; }, { a: 0, r: 0 });
  }, [call.content]);

  return (
    <div className="text-[14px]">
      <button
        type="button"
        onClick={() => { touched.current = true; setOpen((o) => !o); }}
        aria-expanded={open}
        className="glass sheen group flex min-h-9 max-w-full items-center gap-2 rounded-full py-1 pr-3 pl-1 text-left text-mute transition-colors hover:text-ink"
      >
        <span className="relative grid size-7 shrink-0 place-items-center rounded-full bg-accent/12 text-accent">
          <Icon className="size-[15px]" />
          <AnimatePresence>
            {!running && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className={`absolute -right-0.5 -bottom-0.5 grid size-3.5 place-items-center rounded-full ring-2 ring-bg ${call.status === "done" ? "bg-ok" : "bg-bad"}`}
              >
                {call.status === "done" ? <Check className="size-2.5 text-white" strokeWidth={3.5} /> : <X className="size-2.5 text-white" strokeWidth={3.5} />}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className={running ? "shimmer truncate font-medium" : "truncate font-medium"}>{call.label}</span>
        {loc && <span className="hidden max-w-[180px] shrink-0 truncate rounded-md bg-hover px-1.5 font-mono text-[11.5px] text-mute sm:inline">{baseName(loc)}</span>}
        {counts && <span className="shrink-0 font-mono text-[12px] tabular-nums"><span className="text-ok">+{counts.a}</span> <span className="text-bad">−{counts.r}</span></span>}
        {call.ms && !running ? <span className="shrink-0 text-[12px] text-faint tabular-nums">{(call.ms / 1000).toFixed(1)}秒</span> : null}
        <motion.span animate={{ rotate: open ? 90 : 0 }} className="shrink-0 opacity-60 group-hover:opacity-100"><ChevronRight className="size-3.5" /></motion.span>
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
            <div className="mt-1.5 ml-4 space-y-2 border-l-2 border-line pb-1 pl-4">
              {call.content?.map((c, i) =>
                c.type === "diff" ? <DiffView key={i} path={c.path} oldText={c.oldText} newText={c.newText} />
                : c.type === "terminal" ? <TerminalView key={i} command={c.command} output={c.output} exitCode={c.exitCode} running={running} />
                : <p key={i} className="text-[13.5px] whitespace-pre-line text-mute">{c.text}</p>,
              )}
              {!rich && (
                <>
                  <div className="text-[12px] text-faint">ツール <code className="font-mono">{call.name}</code></div>
                  {Object.keys(call.args).length > 0 && (
                    <pre className="glass scroll-soft overflow-x-auto rounded-[14px] px-3 py-2 font-mono text-[12px] leading-5">{JSON.stringify(call.args, null, 2)}</pre>
                  )}
                </>
              )}
              {!call.content?.length && <p className="text-[13.5px] text-mute">{call.result ?? "実行中…"}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
