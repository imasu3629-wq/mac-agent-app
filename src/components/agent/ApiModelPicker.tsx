import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { ModelEffortPicker } from "./ModelEffortPicker";
import { connectionName, refreshModels, setConnectionModel, useConnections } from "../../lib/connections";
import { DEEPSEEK_EFFORTS, updateSettings, useSettings, type DeepSeekEffort } from "../../lib/settings";
import { notify } from "../../lib/notify";
// API の AI で使うモデルを選ぶ。一覧はつないだときに API に聞いたもの。開いたまま文字を打つと、その名前のモデルへ移る。
// DeepSeek は思考量（Effort）も同じチップで選ぶ（off にすると、すぐに答える＝思考モードを切る）
export function ApiModelPicker({ id }: { id: string }) {
  const conn = useConnections().find((c) => c.id === id);
  const { deepseekEffort } = useSettings();
  const [loading, setLoading] = useState(false);
  if (!conn) return null;
  const all = conn.models ?? [];
  const name = connectionName(conn);
  const effort = id === "deepseek" ? DEEPSEEK_EFFORTS.find((e) => e.id === deepseekEffort) ?? DEEPSEEK_EFFORTS[2] : undefined;
  const reload = async () => {
    setLoading(true);
    try { await refreshModels(id); } catch (e) { notify({ kind: "error", title: "モデルの一覧を読めませんでした", detail: String(e) }); }
    finally { setLoading(false); }
  };
  return (
    <ModelEffortPicker
      label={`${name} のモデル${effort ? "と思考量" : ""}（いまは ${conn.model ?? "未選択"}${effort ? `・${effort.name}` : ""}）`}
      name={name}
      models={all.map((m) => ({ value: m, label: m }))}
      model={conn.model ?? null}
      onModel={(m) => setConnectionModel(id, m)}
      modelText={conn.model ?? "モデルを選ぶ"}
      mono
      efforts={effort ? DEEPSEEK_EFFORTS.map((e) => ({ value: e.id, label: e.name, note: e.note })) : undefined}
      effort={effort?.id}
      onEffort={effort ? (v) => updateSettings({ deepseekEffort: (v ?? "high") as DeepSeekEffort }) : undefined}
      effortText={effort?.name}
      status={all.length ? undefined : "モデルの一覧がありません。下の「読み直す」で聞き直します。"}
      actions={[{ label: loading ? "読み直しています…" : "モデルの一覧を読み直す", icon: <RefreshCw />, onSelect: () => void reload(), disabled: loading }]}
      footer="次に送ったときから変わります。"
      tone={conn.model ? undefined : "bad"}
      width={320}
      className="max-w-[260px]"
      compact={480}
    />
  );
}
