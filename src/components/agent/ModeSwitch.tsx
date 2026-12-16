import { useRef, useState } from "react";
import { motion } from "motion/react";
import { ChevronDown, ListChecks, Shield, ShieldAlert, ShieldCheck, ShieldHalf, Zap } from "lucide-react";
import { AGENT_MODES, updateSettings, useSettings, type AgentMode } from "../../lib/settings";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";
import { MenuItem, MenuLabel, Popover } from "./Popover";

const ICONS: Record<AgentMode, typeof Shield> = { plan: ListChecks, ask: ShieldCheck, edits: ShieldHalf, auto: Zap, full: ShieldAlert };

// 入力欄の中の「AI に任せる範囲」。設定の画面と同じものを、送る前にすぐ変えられる
export function ModeSwitch() {
  const { agentMode } = useSettings();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const cur = AGENT_MODES.find((m) => m.id === agentMode) ?? AGENT_MODES[1];
  const Icon = ICONS[cur.id];
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`AI に任せる範囲（いまは ${cur.name}）`}
        title={cur.note}
        className={cn(
          "flex h-9 min-w-0 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium transition-colors hover:bg-hover",
          cur.danger ? "text-bad" : "text-mute hover:text-ink",
        )}
      >
        <Icon className="size-4 shrink-0" />
        <span className="truncate @max-[560px]:hidden">{cur.name}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="shrink-0"><ChevronDown className="size-3.5" /></motion.span>
      </button>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} width={310} label="AI に任せる範囲">
        <MenuLabel>AI に任せる範囲（次に送ったときから）</MenuLabel>
        {AGENT_MODES.map((m) => (
          <MenuItem
            key={m.id}
            icon={ICONS[m.id]}
            label={m.name}
            description={m.note}
            danger={m.danger}
            checked={m.id === cur.id}
            onClick={() => { updateSettings({ agentMode: m.id }); setOpen(false); }}
          />
        ))}
      </Popover>
    </>
  );
}
