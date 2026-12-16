import { useId } from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

// 1行の入力欄。名前・説明・文字数・消すボタンつき
export function TextField({ label, value, onChange, placeholder, hint, maxLength, className }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  maxLength?: number;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <div className="mb-1 flex items-baseline px-1">
        <label htmlFor={id} className="flex-1 text-[14px] font-medium">{label}</label>
        {maxLength && <span className="text-[11.5px] text-faint tabular-nums">{value.length}/{maxLength}</span>}
      </div>
      <div className="flex min-h-10 items-center rounded-[12px] bg-bg/70 px-3 shadow-[0_0_0_0.5px_var(--line)] ring-accent/45 focus-within:ring-2">
        <input
          id={id}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-h` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent py-2 text-[14.5px] outline-none placeholder:text-faint"
        />
        {value && (
          <button type="button" onClick={() => onChange("")} className={cn("-mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink")} aria-label={`${label}を消す`}>
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {hint && <p id={`${id}-h`} className="mt-1 px-1 text-[12px] text-mute">{hint}</p>}
    </div>
  );
}
