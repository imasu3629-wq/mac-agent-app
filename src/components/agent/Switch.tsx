import { Switch as GlassSwitch } from "../liquid-glass/controls/Switch";
import { useAccentHex } from "../../lib/glass";
import { cn } from "../../lib/utils";

// すぐに効く「オン / オフ」。設定の行として、名前と説明の右にスイッチを置く。
// スイッチは Liquid Glass（つまみが動く間ガラスのレンズになる）。色はアクセントカラー
export function Switch({ checked, onChange, label, description, className }: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  className?: string;
}) {
  const color = useAccentHex();
  return (
    <div
      className={cn(
        // 部品の名前の欄を行いっぱいに広げ、文字をこのアプリの大きさと色にする
        "[&>div]:flex [&>div]:w-full [&>div]:gap-3 [&_label]:min-w-0 [&_label]:flex-1",
        "[&_label>span:first-child]:text-[14px] [&_label>span:first-child]:text-ink [&_label>span+span]:mt-0.5 [&_label>span+span]:text-[12px] [&_label>span+span]:leading-snug [&_label>span+span]:text-mute",
        className,
      )}
    >
      <GlassSwitch checked={checked} onChange={onChange} label={label} description={description} labelSide="left" color={color} />
    </div>
  );
}
