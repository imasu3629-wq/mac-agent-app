import { Brain } from "lucide-react";
import { GlassPicker } from "./GlassPicker";
import { DEEPSEEK_EFFORTS, updateSettings, useSettings, type DeepSeekEffort } from "../../lib/settings";

// DeepSeek の Effort（考える深さ。Liquid Glass のセレクト）。off にすると、すぐに答える（思考モードを切る）
export function DeepSeekEffortPicker() {
  const { deepseekEffort } = useSettings();
  const cur = DEEPSEEK_EFFORTS.find((e) => e.id === deepseekEffort) ?? DEEPSEEK_EFFORTS[2];
  return (
    <GlassPicker
      label={`DeepSeek の Effort（いまは ${cur.name}）`}
      value={cur.id}
      onChange={(v) => updateSettings({ deepseekEffort: v as DeepSeekEffort })}
      groups={[{ label: "DeepSeek の Effort", items: DEEPSEEK_EFFORTS.map((e) => ({ value: e.id, label: e.name, note: e.note })) }]}
      width={290}
      footer="次に送ったときから変わります。"
      trigger={
        <>
          <Brain className="size-4 shrink-0" />
          <span className="truncate @max-[480px]:hidden">Effort · {cur.name}</span>
        </>
      }
    />
  );
}
