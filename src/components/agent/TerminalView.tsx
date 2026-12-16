import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { cn } from "../../lib/utils";

// コマンドとその結果。ライトでもダークでも黒い板にして、ターミナルらしく見せる
export function TerminalView({ command, output, exitCode, running, maxLines = 12, className }: {
  command: string;
  output?: string;
  /** 0 なら成功。それ以外はエラーの印を出す */
  exitCode?: number;
  running?: boolean;
  maxLines?: number;
  className?: string;
}) {
  const lines = (output ?? "").replace(/\n$/, "").split("\n").filter((l, i, a) => l !== "" || i < a.length - 1);
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, maxLines);
  const rest = lines.length - shown.length;
  const failed = exitCode != null && exitCode !== 0;

  return (
    <figure className={cn("m-0 overflow-hidden rounded-[14px] bg-[#1c1c1e] text-[#e8e8ed] shadow-[0_0_0_0.5px_rgba(0,0,0,.4)]", className)} aria-label={`コマンド ${command} の結果`}>
      <figcaption className="flex min-h-9 items-center gap-2 border-b border-white/10 px-3 font-mono text-[12px]">
        <span className="text-[#64d2ff]" aria-hidden>$</span>
        <span className="min-w-0 flex-1 truncate">{command}</span>
        {running ? (
          <span className="shrink-0 font-sans text-[11.5px] text-white/50">実行中…</span>
        ) : exitCode != null ? (
          <span className={cn("shrink-0 rounded-full px-1.5 font-sans text-[11px] font-medium", failed ? "bg-[#ff453a]/20 text-[#ff8a80]" : "bg-[#30d158]/18 text-[#7ee89a]")}>
            {failed ? `エラー（終了コード ${exitCode}）` : "成功"}
          </span>
        ) : null}
      </figcaption>
      {shown.length > 0 && (
        <pre className="scroll-soft m-0 overflow-x-auto px-3 py-2 font-mono text-[12px] leading-5 whitespace-pre text-white/85">{shown.join("\n")}</pre>
      )}
      {rest > 0 && (
        <button type="button" onClick={() => setAll(true)} className="flex min-h-8 w-full items-center justify-center gap-1 border-t border-white/10 text-[12px] font-medium text-white/60 hover:bg-white/5 hover:text-white">
          <ChevronsUpDown className="size-3.5" />残り {rest} 行を表示
        </button>
      )}
    </figure>
  );
}
