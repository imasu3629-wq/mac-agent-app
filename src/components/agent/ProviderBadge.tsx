import { Server, Users } from "lucide-react";
import { isCustomId, providerDef } from "../../lib/catalog";
import { cn } from "../../lib/utils";

/**
 * AI の目印。決まった AI は、その会社のアイコン（LobeHub Icons、MIT）を角の丸い板に載せる。
 * 色のないアイコン（OpenAI など）は文字の色（currentColor）で描くので、ダークモードでも見える。
 * カスタム API はサーバーの絵、チームは人の絵。
 */
export function ProviderBadge({ provider, size = 32, className }: { provider: string; size?: number; className?: string }) {
  const box = cn(
    "grid shrink-0 place-items-center rounded-[28%] bg-[light-dark(#fff,#2c2c2e)] text-[light-dark(#1d1d1f,#f5f5f7)] shadow-[0_0_0_0.5px_var(--line),0_1px_3px_-1px_rgba(0,0,0,.25)]",
    className,
  );
  const inner = { width: size * 0.62, height: size * 0.62 };
  if (provider === "team") {
    return <span aria-hidden className={cn(box, "text-accent")} style={{ width: size, height: size }}><Users style={inner} /></span>;
  }
  const def = providerDef(provider);
  if (!def || isCustomId(provider)) {
    return <span aria-hidden className={cn(box, "text-mute")} style={{ width: size, height: size }}><Server style={{ width: size * 0.5, height: size * 0.5 }} /></span>;
  }
  return (
    <span aria-hidden className={box} style={{ width: size, height: size }}>
      {/* 中身は src/assets/providers の決まった SVG だけ（外から来た文字は入らない） */}
      <span className="block [&>svg]:h-full [&>svg]:w-full" style={inner} dangerouslySetInnerHTML={{ __html: def.icon }} />
    </span>
  );
}
