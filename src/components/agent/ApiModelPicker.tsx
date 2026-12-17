import { useState } from "react";
import { Cpu, RefreshCw } from "lucide-react";
import { GlassPicker } from "./GlassPicker";
import { connectionName, refreshModels, setConnectionModel, useConnections } from "../../lib/connections";
import { notify } from "../../lib/notify";

// API の AI で使うモデルを選ぶ（Liquid Glass のセレクト）。一覧はつないだときに API に聞いたもの。
// 開いたまま文字を打つと、その名前のモデルへ移る
export function ApiModelPicker({ id }: { id: string }) {
  const conn = useConnections().find((c) => c.id === id);
  const [loading, setLoading] = useState(false);
  if (!conn) return null;
  const all = conn.models ?? [];
  const name = connectionName(conn);
  const reload = async () => {
    setLoading(true);
    try { await refreshModels(id); } catch (e) { notify({ kind: "error", title: "モデルの一覧を読めませんでした", detail: String(e) }); }
    finally { setLoading(false); }
  };
  return (
    <GlassPicker
      label={`${name} のモデル（いまは ${conn.model ?? "未選択"}）`}
      value={conn.model ?? null}
      onChange={(m) => setConnectionModel(id, m)}
      groups={[{ label: `${name} のモデル`, items: all.map((m) => ({ value: m, label: m, mono: true })) }]}
      rows="one"
      width={320}
      status={all.length ? undefined : "モデルの一覧がありません。下の「読み直す」で聞き直します。"}
      actions={[{ label: loading ? "読み直しています…" : "モデルの一覧を読み直す", icon: <RefreshCw />, onSelect: () => void reload(), disabled: loading }]}
      footer="次に送ったときから変わります。"
      tone={conn.model ? undefined : "bad"}
      trigger={
        <>
          <Cpu className="size-4 shrink-0" />
          <span className="max-w-[160px] truncate font-mono text-[12.5px] @max-[520px]:hidden">{conn.model ?? "モデルを選ぶ"}</span>
        </>
      }
    />
  );
}
