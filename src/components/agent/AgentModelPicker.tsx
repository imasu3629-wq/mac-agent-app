import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Check, ChevronDown, Cpu, RefreshCw } from "lucide-react";
import type { AgentKind } from "../../lib/types";
import { choicesOf, effortName, findOption, modelName, useAgentOptions } from "../../lib/agentConfig";
import { AGENT_NAMES, loadAgentOptions } from "../../lib/acpProvider";
import { updateSettings, useSettings } from "../../lib/settings";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";
import { MenuLabel, MenuSeparator, Popover } from "./Popover";

/** この起動のあいだに一度読み込んだか（毎回 AI を起動しないように） */
const refreshed = new Set<AgentKind>();

// Claude Code・Codex の中のモデルと、考える深さを選ぶ。選択肢は AI から聞いたものを出す
export function AgentModelPicker({ kind }: { kind: AgentKind }) {
  const options = useAgentOptions(kind);
  const settings = useSettings();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const modelOpt = findOption(options, "model");
  const effortOpt = findOption(options, "thought_level");
  const models = choicesOf(modelOpt);
  const efforts = choicesOf(effortOpt);
  const wantModel = settings.agentModels[kind];
  const wantEffort = settings.agentEffort[kind];
  const model = models.find((c) => c.value === wantModel);
  const effort = efforts.find((c) => c.value === wantEffort);
  const label = model ? modelName(model).replace(/（.*）$/, "") : "標準のモデル";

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
  const toggle = () => {
    const next = !open;
    setOpen(next);
    // 初めて開いたときは、AI から最新の選択肢を聞く（覚えている選択肢は、その間も出しておく）
    if (next && !refreshed.has(kind) && !loading) void load();
  };
  const pickModel = (value: string | undefined) => updateSettings({ agentModels: { ...settings.agentModels, [kind]: value } });
  const pickEffort = (value: string | undefined) => updateSettings({ agentEffort: { ...settings.agentEffort, [kind]: value } });
  // 開いたら、選んでいるモデルが見えるところまで一覧を送る
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => list.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: "nearest" }), 60);
    return () => clearTimeout(t);
  }, [open, models.length]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${AGENT_NAMES[kind]} のモデル（いまは ${label}${effort ? `・Effort ${effortName(effort)}` : ""}）`}
        className="flex h-9 max-w-[200px] min-w-0 shrink items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-mute transition-colors hover:bg-hover hover:text-ink"
      >
        <Cpu className="size-4 shrink-0" />
        <span className="truncate @max-[480px]:hidden">{label}{effort ? ` · ${effortName(effort)}` : ""}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="shrink-0"><ChevronDown className="size-3.5" /></motion.span>
      </button>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} width={330} label={`${AGENT_NAMES[kind]} のモデル`} className="flex flex-col overflow-hidden">
        {/* 考える深さは、モデルの一覧が長くても見えるよう、いちばん上に置く */}
        {efforts.length > 0 && (
          <div className="shrink-0">
            <MenuLabel>Effort</MenuLabel>
            <div className="flex flex-wrap gap-1 px-2 pb-2" role="radiogroup" aria-label="Effort">
              <EffortChip on={!effort} onClick={() => pickEffort(undefined)}>default</EffortChip>
              {efforts.filter((c) => c.value !== "default").map((c) => (
                <EffortChip key={c.value} on={effort?.value === c.value} title={c.description} onClick={() => pickEffort(c.value)}>{effortName(c)}</EffortChip>
              ))}
            </div>
            <MenuSeparator />
          </div>
        )}
        <div className="flex shrink-0 items-center pr-1">
          <span className="flex-1"><MenuLabel>{AGENT_NAMES[kind]} のモデル</MenuLabel></span>
          <button type="button" onClick={() => void load()} disabled={loading} className="grid size-7 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink disabled:opacity-50" aria-label="選択肢を読み込み直す" title="AI から選択肢を読み込み直す">
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </button>
        </div>
        {!models.length && (
          <p className="px-2.5 pt-0.5 pb-2 text-[12.5px] leading-snug text-mute" role="status">
            {loading ? `${AGENT_NAMES[kind]} から選択肢を聞いています…（初めは少し時間がかかります）` : error || "まだ選択肢がわかりません。上の ↻ で読み込みます。"}
          </p>
        )}
        {error && models.length > 0 && <p className="px-2.5 pb-1 text-[12px] leading-snug text-bad">{error}</p>}
        {/* モデルの一覧だけを、この中でスクロールする */}
        {models.length > 0 && (
          <div ref={list} className="scroll-soft min-h-0 flex-1 overflow-y-auto" role="radiogroup" aria-label={`${AGENT_NAMES[kind]} のモデル`}>
            <ModelRow name="標準のモデル" note={`${AGENT_NAMES[kind]} の設定のまま`} on={!model} onClick={() => { pickModel(undefined); setOpen(false); }} />
            {models.filter((c) => c.value !== "default").map((c) => (
              <ModelRow key={c.value} name={modelName(c)} note={c.description} on={model?.value === c.value} onClick={() => { pickModel(c.value); setOpen(false); }} />
            ))}
          </div>
        )}
        <p className="shrink-0 border-t border-line px-2.5 pt-1.5 pb-1 text-[11.5px] text-faint">次に送ったときから変わります。使った分は {AGENT_NAMES[kind]} のプランの利用枠から引かれます。</p>
      </Popover>
    </>
  );
}

/** モデルの行。名前と説明を 1 行に収める（説明はマウスを乗せると全部見える） */
function ModelRow({ name, note, on, onClick }: { name: string; note?: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      title={note}
      className="flex min-h-8 w-full items-center gap-2 rounded-[9px] px-2.5 py-1 text-left text-[13.5px] transition-colors hover:bg-hover"
    >
      <span className="shrink-0 font-medium">{name}</span>
      {note && <span className="min-w-0 flex-1 truncate text-[12px] text-mute">{note}</span>}
      {!note && <span className="flex-1" />}
      {on && <Check className="size-4 shrink-0 text-accent" />}
    </button>
  );
}

function EffortChip({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      title={title}
      onClick={onClick}
      className={cn("min-h-7 rounded-full px-2.5 text-[12.5px] font-medium transition-colors", on ? "bg-accent text-white" : "bg-hover text-mute hover:text-ink")}
    >
      {children}
    </button>
  );
}
