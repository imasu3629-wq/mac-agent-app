import { ListChecks, Shield, ShieldAlert, ShieldCheck, ShieldHalf, Zap } from "lucide-react";
import { AGENT_MODES, updateSettings, useSettings, type AgentMode } from "../../lib/settings";
import { GlassPicker } from "./GlassPicker";
import { Tooltip } from "./Tooltip";

const ICONS: Record<AgentMode, typeof Shield> = { plan: ListChecks, ask: ShieldCheck, edits: ShieldHalf, auto: Zap, full: ShieldAlert };

// 入力欄の中の「AI に任せる範囲」。設定の画面と同じものを、送る前にすぐ変えられる。
// ＋ と同じ、アイコンだけの丸いチップ（いまの範囲は、アイコンと、マウスを止めたときの札でわかる）。「すべて許可」のときだけ赤くして注意を促す
export function ModeSwitch() {
  const { agentMode } = useSettings();
  const cur = AGENT_MODES.find((m) => m.id === agentMode) ?? AGENT_MODES[1];
  const Icon = ICONS[cur.id];
  return (
    <Tooltip label={`任せる範囲：${cur.name}`} side="top">
      <GlassPicker
        label={`AI に任せる範囲（いまは ${cur.name}）`}
        value={cur.id}
        onChange={(v) => updateSettings({ agentMode: v as AgentMode })}
        groups={[{
          label: "AI に任せる範囲",
          items: AGENT_MODES.map((m) => {
            const I = ICONS[m.id];
            return { value: m.id, label: m.name, note: m.note, icon: <I className={`size-4 shrink-0 ${m.danger ? "text-bad" : "opacity-70"}`} /> };
          }),
        }]}
        width={330}
        footer="次に送ったときから変わります。"
        tone={cur.danger ? "bad" : undefined}
        icon
        chevron={false}
        trigger={<Icon className="size-[18px] shrink-0" />}
      />
    </Tooltip>
  );
}
