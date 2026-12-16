import { Users } from "lucide-react";
import { baseModel } from "../../lib/models";

/** AI ごとの目印（頭文字と色）。会社のロゴは使わず、見分けるための色だけにする */
const LOOK: Record<string, { letter: string; color: string }> = {
  claude: { letter: "C", color: "#d97757" },
  codex: { letter: "Cx", color: "#10a37f" },
  deepseek: { letter: "D", color: "#4d6bfe" },
};
const lookOf = (provider: string) => {
  const m = baseModel(provider);
  return LOOK[m?.agent ?? m?.api ?? ""] ?? { letter: (m?.name ?? provider).slice(0, 1).toUpperCase() || "?", color: "#8e8e93" };
};
/** DeepSeek のように同じ会社の中で分かれるモデルは、小さな字で見分ける */
const subLabel = (provider: string) => (provider === "deepseek-v4-pro" ? "Pro" : provider === "deepseek-flash" ? "F" : "");

export function ProviderBadge({ provider, size = 32 }: { provider: string; size?: number }) {
  if (provider === "team") {
    return (
      <span className="grid shrink-0 place-items-center rounded-full bg-accent/15 text-accent" style={{ width: size, height: size }} aria-hidden>
        <Users style={{ width: size * 0.5, height: size * 0.5 }} />
      </span>
    );
  }
  const { letter, color } = lookOf(provider);
  const sub = subLabel(provider);
  return (
    <span
      aria-hidden
      className="relative grid shrink-0 place-items-center rounded-full font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_2px_6px_-2px_rgba(0,0,0,.35)]"
      style={{ width: size, height: size, fontSize: size * (letter.length > 1 ? 0.36 : 0.44), background: `linear-gradient(160deg, color-mix(in srgb, ${color} 70%, white), ${color})` }}
    >
      {letter}
      {sub && (
        <span className="absolute -right-1 -bottom-1 rounded-full bg-bg px-1 text-[9px] leading-[14px] font-bold shadow-[0_0_0_1px_var(--line)]" style={{ color }}>
          {sub}
        </span>
      )}
    </span>
  );
}
