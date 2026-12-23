import { Fragment, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectItemIndicator, SelectList, SelectSeparator, SelectTrigger } from "@ui-sdk/react/select";
import { cn } from "../../lib/utils";
/*
 * 入力欄のチップから開く選択（＋・AI・モデル・Effort・任せる範囲）。
 * 軽さを優先して、ガラスは CSS だけで描く（WebGL もページの写しも使わない）。
 * - チップの見た目は index.css の .chip
 * - 一覧は .glass-menu の板が、押したところから 0.14 秒でふわっと出る（.pop。data-starting-style / data-ending-style は UI SDK が付ける）
 * - 押した瞬間に開く（UI SDK の Select は押したときに開く）
 */
export type PickItem = {
  value: string;
  /** 一覧とチップに出す名前（文字を打って探すときにも使う） */
  label: string;
  /** 名前の下（または横）に出す説明 */
  note?: string;
  icon?: ReactNode;
  /** 文字を等幅にする（モデルの id など） */
  mono?: boolean;
  disabled?: boolean;
};
export type PickGroup = { label?: string; items: PickItem[] };
/** 名前を隠して丸くなる入力欄の幅（index.css に、この幅ごとの決まりがある） */
export type ChipCompact = 460 | 480 | 520 | 620;
/** 選ぶものではなく、押すと何かをする行（「プロバイダーを追加…」など）。いちばん下に並ぶ */
export type PickAction = { label: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean };
const ACTION = "\u0000action:";

const ROW = "relative flex cursor-pointer items-center gap-3 rounded-[10px] px-3 outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-hover";

export function GlassPicker({ value, onChange, groups, actions, trigger, label, width = 300, rows = "two", status, footer, onOpenChange, className, tone, chevron = true, icon, compact }: {
  value: string | null;
  onChange: (value: string) => void;
  groups: PickGroup[];
  actions?: PickAction[];
  /** チップの中身（アイコンと名前） */
  trigger: ReactNode;
  /** 読み上げの名前（「モデルを選ぶ（いまは …）」など） */
  label: string;
  width?: number;
  /** two: 名前の下に説明 / one: 名前の横に説明（短い一覧） */
  rows?: "one" | "two";
  /** 一覧の上に出す知らせ（読み込み中など） */
  status?: ReactNode;
  /** 一覧の下に出す小さな注意書き */
  footer?: ReactNode;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  /** チップの文字の色（未選択の注意など） */
  tone?: "bad";
  /** 名前の右の ∨ を出すか */
  chevron?: boolean;
  /** アイコンだけの丸いチップ（＋・任せる範囲） */
  icon?: boolean;
  /** 入力欄がこの幅（px）より狭いときは、名前を隠してアイコンだけの丸いチップにする（index.css の .chip[data-compact]） */
  compact?: ChipCompact;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next: unknown, details: { cancel: () => void }) => {
        const v = next as string | null;
        if (v == null) return;
        if (v.startsWith(ACTION)) {
          // 押した行の仕事をして、選んだものは変えない
          details.cancel();
          actions?.[Number(v.slice(ACTION.length))]?.onSelect();
          return;
        }
        onChange(v);
      }}
      onOpenChange={(open: boolean) => onOpenChange?.(open)}
    >
      <SelectTrigger
        aria-label={label}
        data-round={icon ? "" : undefined}
        data-compact={compact}
        className={cn(
          "chip group/pick min-w-0 shrink gap-1 text-[13px] font-medium",
          !icon && "px-2.5",
          tone === "bad" ? "text-bad" : "text-mute hover:text-ink data-[open]:text-ink",
          className,
        )}
      >
        {trigger}
        {chevron && <ChevronDown className="size-3.5 shrink-0 transition-transform duration-150 group-data-[open]/pick:rotate-180" />}
      </SelectTrigger>
      <SelectContent
        side="top"
        align="start"
        sideOffset={10}
        collisionPadding={10}
        style={{ width }}
        className="glass-menu pop z-50 flex max-w-[calc(100vw-24px)] flex-col rounded-[18px] p-1.5 text-[14px] text-ink outline-none [backdrop-filter:none]"
      >
        <SelectList className="scroll-soft max-h-[min(26rem,calc(var(--available-height)-24px))] min-h-0 overflow-y-auto outline-none">
          {status && <div className="px-3 pt-1.5 pb-1 text-[12.5px] leading-snug text-mute" role="status">{status}</div>}
          {groups.map((g, gi) => (
            <Fragment key={gi}>
              {gi > 0 && <SelectSeparator className="mx-3 my-1.5 h-px bg-line" />}
              <SelectGroup>
                {g.label && <SelectGroupLabel className="px-3 pt-1.5 pb-1 text-[11.5px] font-semibold text-faint">{g.label}</SelectGroupLabel>}
                {g.items.map((it) => (
                  <SelectItem
                    key={it.value}
                    value={it.value}
                    label={it.label}
                    disabled={it.disabled}
                    title={it.note}
                    className={cn(ROW, "data-[selected]:font-semibold", rows === "two" ? "min-h-11 py-1.5" : "min-h-9 py-1")}
                  >
                    {it.icon}
                    {rows === "two" ? (
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate font-medium", it.mono && "font-mono text-[13px]")}>{it.label}</span>
                        {it.note && <span className="block truncate text-[12px] font-normal text-mute">{it.note}</span>}
                      </span>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-baseline gap-2">
                        <span className={cn("shrink-0 font-medium", it.mono && "font-mono text-[13px]")}>{it.label}</span>
                        {it.note && <span className="min-w-0 truncate text-[12px] font-normal text-mute">{it.note}</span>}
                      </span>
                    )}
                    <SelectItemIndicator className="shrink-0 text-accent"><Check className="size-4" /></SelectItemIndicator>
                  </SelectItem>
                ))}
              </SelectGroup>
            </Fragment>
          ))}
          {actions && actions.length > 0 && (
            <>
              {groups.some((g) => g.items.length) && <SelectSeparator className="mx-3 my-1.5 h-px bg-line" />}
              {actions.map((a, i) => (
                <SelectItem
                  key={i}
                  value={`${ACTION}${i}`}
                  label={a.label}
                  disabled={a.disabled}
                  className={cn(ROW, "min-h-10 font-medium text-accent [&_svg]:size-4")}
                >
                  {a.icon}
                  {a.label}
                </SelectItem>
              ))}
            </>
          )}
          {footer && <p className="mt-1 px-3 pt-1 pb-1 text-[11.5px] leading-snug text-faint">{footer}</p>}
        </SelectList>
      </SelectContent>
    </Select>
  );
}
