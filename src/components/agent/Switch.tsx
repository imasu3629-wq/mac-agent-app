import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "../../lib/utils";
import { snappy } from "../../lib/motion";

// すぐに効く「オン / オフ」。設定の行として、名前と説明の右にスイッチを置く
export function Switch({ checked, onChange, label, description, className }: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[14px] font-medium">{label}</label>
        {description && <p id={`${id}-d`} className="mt-0.5 text-[12px] leading-snug text-mute">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-d` : undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-[26px] w-[44px] shrink-0 rounded-full p-[2px] transition-colors duration-200",
          checked ? "bg-accent" : "bg-[color-mix(in_srgb,var(--ink)_16%,transparent)]",
        )}
      >
        <motion.span
          initial={false}
          animate={{ x: checked ? 18 : 0 }}
          transition={snappy}
          className="block size-[22px] rounded-full bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,.12),0_2px_5px_-1px_rgba(0,0,0,.3)]"
        />
      </button>
    </div>
  );
}
