import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { ModelEffortPicker } from "./ModelEffortPicker";
import type { AgentKind } from "../../lib/types";
import { choicesOf, effortName, findOption, modelName, useAgentOptions } from "../../lib/agentConfig";
import { AGENT_NAMES, loadAgentOptions } from "../../lib/acpProvider";
import { updateSettings, useSettings } from "../../lib/settings";

// このアプリを開いてから、AI に選択肢を聞き直したか
const refreshed = new Set<AgentKind>();
/** 「標準」（AI の設定のまま）を表す値 */
const DEFAULT = "\u0001default";

// エージェント（Claude Code・Codex など）のモデルと思考量（Effort）を、1 つのチップで選ぶ（上にモデル、その下に思考量のメーター）。
// 選択肢は AI から聞いたものを出す（初めて一覧を開いたときに聞く）
export function AgentModelPicker({ kind }: { kind: AgentKind }) {
  const options = useAgentOptions(kind);
  const settings = useSettings();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const models = choicesOf(findOption(options, "model"));
  const efforts = choicesOf(findOption(options, "thought_level"));
  const model = models.find((c) => c.value === settings.agentModels[kind]);
  const effort = efforts.find((c) => c.value === settings.agentEffort[kind]);
  const label = model ? modelName(model).replace(/（.*）$/, "") : "標準のモデル";
  const effortText = effort ? effortName(effort) : "default";
  const name = AGENT_NAMES[kind];

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      await loadAgentOptions(kind);
      refreshed.add(kind);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };
  // 初めて開いたときは、AI から最新の選択肢を聞く（覚えている選択肢は、その間も出しておく）
  const onOpen = (open: boolean) => { if (open && !refreshed.has(kind) && !loading) void load(); };
  const pickModel = (v: string) => updateSettings({ agentModels: { ...settings.agentModels, [kind]: v === DEFAULT ? undefined : v } });
  const pickEffort = (v: string | null) => updateSettings({ agentEffort: { ...settings.agentEffort, [kind]: v ?? undefined } });

  return (
    <ModelEffortPicker
      label={`${name} のモデルと思考量（いまは ${label}・${effortText}）`}
      name={name}
      models={[
        { value: DEFAULT, label: "標準のモデル", note: `${name} の設定のまま` },
        ...models.filter((c) => c.value !== "default").map((c) => ({ value: c.value, label: modelName(c), note: c.description })),
      ]}
      model={model?.value ?? DEFAULT}
      onModel={pickModel}
      modelText={label}
      efforts={efforts.length ? efforts.filter((c) => c.value !== "default").map((c) => ({ value: c.value, label: effortName(c), note: c.description })) : undefined}
      effort={effort?.value ?? null}
      onEffort={pickEffort}
      effortText={effortText}
      allowDefault
      onOpenChange={onOpen}
      status={loading && !models.length ? `${name} から選択肢を聞いています…（初めは少し時間がかかります）` : error ? <span className="text-bad">{error}</span> : undefined}
      actions={[{ label: loading ? "読み込んでいます…" : "AI から選択肢を読み込み直す", icon: <RefreshCw />, onSelect: () => void load(), disabled: loading }]}
      footer={`次に送ったときから変わります。使った分は ${name} のプランの利用枠から引かれます。`}
      className="max-w-[260px]"
      compact={480}
    />
  );
}
