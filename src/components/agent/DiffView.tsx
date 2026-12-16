import { useMemo, useState } from "react";
import { ChevronsUpDown, FileDiff, FilePlus } from "lucide-react";
import { diffLines, withContext, type DiffItem } from "../../lib/diff";
import { cn } from "../../lib/utils";

const baseName = (p: string) => p.split("/").filter(Boolean).pop() ?? p;
const dirName = (p: string) => { const i = p.lastIndexOf("/"); return i >= 0 ? p.slice(0, i + 1) : ""; };

// ファイルの変更点。足した行は緑、消した行は赤。変更のない行は前後3行だけ残して省く
export function DiffView({ path, oldText, newText, maxLines = 14, className }: {
  path: string;
  /** 前の中身。null / undefined なら新しいファイル */
  oldText?: string | null;
  newText: string;
  /** 最初に見せる行の数。超えたら「残りを表示」 */
  maxLines?: number;
  className?: string;
}) {
  const { lines, added, removed } = useMemo(() => diffLines(oldText, newText), [oldText, newText]);
  const items = useMemo(() => withContext(lines, 3), [lines]);
  const [all, setAll] = useState(false);
  const isNew = oldText == null;
  const shown = all ? items : items.slice(0, maxLines);
  const rest = items.length - shown.length;
  const Icon = isNew ? FilePlus : FileDiff;

  return (
    <figure className={cn("m-0 overflow-hidden rounded-[14px] bg-bg shadow-[0_0_0_0.5px_var(--line),0_1px_2px_rgba(0,0,0,.04)]", className)} aria-label={`${path} の変更（${added}行追加、${removed}行削除）`}>
      <figcaption className="flex min-h-9 items-center gap-2 border-b border-line bg-hover px-3 text-[12.5px]">
        <Icon className="size-3.5 shrink-0 text-mute" />
        <span className="min-w-0 truncate"><span className="text-faint">{dirName(path)}</span><span className="font-medium">{baseName(path)}</span></span>
        {isNew && <span className="shrink-0 rounded-full bg-accent/12 px-1.5 text-[11px] font-medium text-accent">新しいファイル</span>}
        <span className="ml-auto shrink-0 font-mono text-[12px] tabular-nums"><span className="text-ok">+{added}</span> <span className="text-bad">−{removed}</span></span>
      </figcaption>
      <div className="scroll-soft overflow-x-auto">
        <table className="w-full border-collapse font-mono text-[12px] leading-5">
          <tbody>
            {shown.map((it, i) => <Row key={i} item={it} />)}
          </tbody>
        </table>
      </div>
      {rest > 0 && (
        <button type="button" onClick={() => setAll(true)} className="flex min-h-8 w-full items-center justify-center gap-1 border-t border-line text-[12px] font-medium text-mute hover:bg-hover hover:text-ink">
          <ChevronsUpDown className="size-3.5" />残り {rest} 行を表示
        </button>
      )}
    </figure>
  );
}

function Row({ item }: { item: DiffItem }) {
  if (item.type === "skip") {
    return (
      <tr className="bg-hover/60 text-faint">
        <td colSpan={4} className="px-3 py-0.5 text-[11.5px]">⋯ 変更のない {item.count} 行</td>
      </tr>
    );
  }
  const mark = item.type === "add" ? "+" : item.type === "del" ? "−" : " ";
  return (
    <tr className={cn(item.type === "add" && "bg-ok/12", item.type === "del" && "bg-bad/10")}>
      <td className="w-px py-0 pr-1 pl-3 text-right text-faint tabular-nums select-none">{item.oldNo ?? ""}</td>
      <td className="w-px px-1 py-0 text-right text-faint tabular-nums select-none">{item.newNo ?? ""}</td>
      <td className={cn("w-px py-0 pr-1 pl-2 select-none", item.type === "add" ? "text-ok" : item.type === "del" ? "text-bad" : "text-faint")}>{mark}</td>
      <td className="py-0 pr-4 whitespace-pre">{item.text || " "}</td>
    </tr>
  );
}
