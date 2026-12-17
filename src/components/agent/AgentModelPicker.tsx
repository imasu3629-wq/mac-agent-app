import { useState } from "react";
import { Brain, Cpu, RefreshCw } from "lucide-react";
import { GlassPicker } from "./GlassPicker";
import type { AgentKind } from "../../lib/types";
import { choicesOf, effortName, findOption, modelName, useAgentOptions } from "../../lib/agentConfig";
import { AGENT_NAMES, loadAgentOptions } from "../../lib/acpProvider";
import { updateSettings, useSettings } from "../../lib/settings";

// このアプリを開いてから、AI に選択肢を聞き直したか
const refreshed = new Set<AgentKind>();
/** 「標準」（AI の設定のまま）を表す値 */
const DEFAULT = "\u0001default";

// エージェント（Claude Code・Codex など）の中のモデルと Effort を選ぶ。どちらも Liquid Glass のセレクト。
// 選択肢は AI から聞いたものを出す（初めてモデルの一覧を開いたときに聞く）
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
  const pickEffort = (v: string) => updateSettings({ agentEffort: { ...settings.agentEffort, [kind]: v === DEFAULT ? undefined : v } });
  const footer = `次に送ったときから変わります。使った分は ${name} のプランの利用枠から引かれます。`;

  return (
    <>
      <GlassPicker
        label={`${name} のモデル（いまは ${label}）`}
        value={model?.value ?? DEFAULT}
        onChange={pickModel}
        onOpenChange={onOpen}
        groups={[{
          label: `${name} のモデル`,
          items: [
            { value: DEFAULT, label: "標準のモデル", note: `${name} の設定のまま` },
            ...models.filter((c) => c.value !== "default").map((c) => ({ value: c.value, label: modelName(c), note: c.description })),
          ],
        }]}
        rows="one"
        width={340}
        status={loading && !models.length ? `${name} から選択肢を聞いています…（初めは少し時間がかかります）` : error ? <span className="text-bad">{error}</span> : undefined}
        actions={[{ label: loading ? "読み込んでいます…" : "AI から選択肢を読み込み直す", icon: <RefreshCw />, onSelect: () => void load(), disabled: loading }]}
        footer={footer}
        className="max-w-[200px]"
        trigger={
          <>
            <Cpu className="size-4 shrink-0" />
            <span className="truncate @max-[480px]:hidden">{label}</span>
          </>
        }
      />
      {efforts.length > 0 && (
        <GlassPicker
          label={`${name} の Effort（いまは ${effort ? effortName(effort) : "default"}）`}
          value={effort?.value ?? DEFAULT}
          onChange={pickEffort}
          groups={[{
            label: `${name} の Effort`,
            items: [
              { value: DEFAULT, label: "default", note: `${name} の設定のまま` },
              ...efforts.filter((c) => c.value !== "default").map((c) => ({ value: c.value, label: effortName(c), note: c.description })),
            ],
          }]}
          rows="one"
          width={300}
          footer={footer}
          trigger={
            <>
              <Brain className="size-4 shrink-0" />
              <span className="truncate @max-[520px]:hidden">{effort ? effortName(effort) : "default"}</span>
            </>
          }
        />
      )}
    </>
  );
}
