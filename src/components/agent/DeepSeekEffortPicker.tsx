import { useRef, useState } from "react";
import { motion } from "motion/react";
import { Brain, ChevronDown } from "lucide-react";
import { DEEPSEEK_EFFORTS, updateSettings, useSettings } from "../../lib/settings";
import { spring } from "../../lib/motion";
import { MenuItem, MenuLabel, Popover } from "./Popover";

// DeepSeek の Effort（考える深さ）。off にすると、すぐに答える（思考モードを切る）
export function DeepSeekEffortPicker() {
  const { deepseekEffort } = useSettings();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const cur = DEEPSEEK_EFFORTS.find((e) => e.id === deepseekEffort) ?? DEEPSEEK_EFFORTS[2];
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`DeepSeek の Effort（いまは ${cur.name}）`}
        title={cur.note}
        className="flex h-9 min-w-0 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-mute transition-colors hover:bg-hover hover:text-ink"
      >
        <Brain className="size-4 shrink-0" />
        <span className="truncate @max-[480px]:hidden">Effort · {cur.name}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring} className="shrink-0"><ChevronDown className="size-3.5" /></motion.span>
      </button>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} width={290} label="DeepSeek の Effort">
        <MenuLabel>DeepSeek の Effort（次に送ったときから）</MenuLabel>
        {DEEPSEEK_EFFORTS.map((e) => (
          <MenuItem key={e.id} label={e.name} description={e.note} checked={e.id === cur.id} onClick={() => { updateSettings({ deepseekEffort: e.id }); setOpen(false); }} />
        ))}
      </Popover>
    </>
  );
}
