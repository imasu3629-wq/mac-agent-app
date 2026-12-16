import { useRef, useState } from "react";
import { motion } from "motion/react";
import { ChevronDown, Cpu, RefreshCw, Search } from "lucide-react";
import { connectionName, refreshModels, setConnectionModel, useConnections } from "../../lib/connections";
import { notify } from "../../lib/notify";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";
import { MenuItem, MenuLabel, MenuSeparator, Popover } from "./Popover";

// API の AI で使うモデルを選ぶ。一覧はつないだときに API に聞いたもの。多いときは名前で絞り込める
export function ApiModelPicker({ id }: { id: string }) {
  const conn = useConnections().find((c) => c.id === id);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  if (!conn) return null;
  const all = conn.models ?? [];
  const q = query.trim().toLowerCase();
  const list = q ? all.filter((m) => m.toLowerCase().includes(q)) : all;
  const name = connectionName(conn);
  const reload = async () => {
    setLoading(true);
    try { await refreshModels(id); } catch (e) { notify({ kind: "error", title: "モデルの一覧を読めませんでした", detail: String(e) }); }
    finally { setLoading(false); }
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => { setOpen((o) => !o); setQuery(""); }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name} のモデル（いまは ${conn.model ?? "未選択"}）`}
        className={cn("flex h-9 min-w-0 shrink items-center gap-1 rounded-full px-2.5 text-[13px] font-medium transition-colors hover:bg-hover", conn.model ? "text-mute hover:text-ink" : "text-bad")}
      >
        <Cpu className="size-4 shrink-0" />
        <span className="max-w-[160px] truncate font-mono text-[12.5px] @max-[520px]:hidden">{conn.model ?? "モデルを選ぶ"}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="shrink-0"><ChevronDown className="size-3.5" /></motion.span>
      </button>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} width={320} label={`${name} のモデル`}>
        <MenuLabel>{name} のモデル（次に送ったときから）</MenuLabel>
        {all.length > 8 && (
          <label className="mx-1 mb-1 flex min-h-8 items-center gap-1.5 rounded-[9px] bg-hover px-2">
            <Search className="size-3.5 text-mute" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="モデルを探す" aria-label="モデルを探す" className="w-full bg-transparent text-[13px] outline-none placeholder:text-faint" />
          </label>
        )}
        <div className="max-h-[300px] overflow-y-auto">
          {list.map((m) => (
            <MenuItem key={m} label={m} checked={m === conn.model} onClick={() => { setConnectionModel(id, m); setOpen(false); }} />
          ))}
          {!list.length && <p className="px-2.5 py-2 text-[12.5px] text-mute">{all.length ? "見つかりません" : "モデルの一覧がありません。読み直してください。"}</p>}
        </div>
        <MenuSeparator />
        <MenuItem icon={RefreshCw} label={loading ? "読み直しています…" : "モデルの一覧を読み直す"} disabled={loading} onClick={() => void reload()} />
      </Popover>
    </>
  );
}
