import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectItemIndicator, SelectList, SelectSeparator, SelectTrigger } from "@ui-sdk/react/select";
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from "../liquid-glass/glass-popup";
import { cn } from "../../lib/utils";

/*
 * 入力欄のチップから開く選択（AI・モデル・Effort）。
 * Liquid Glass UI の GlassSelect（src/components/liquid-glass/glass-select.tsx）と同じ組み立て方で、
 * UI SDK の Select に GlassPopup を付けている：押すとボタンから一覧がガラスのままふくらみ、
 * 間の首がのびて切れ、項目が順に出てくる。閉じるときは同じ動きを逆に。
 * 速さはアプリ全体で Liquid Glass の quick（250ms で開き 200ms で閉じる。src/main.tsx）。
 * 見出し・区切り線・知らせ・注意書きも、選ぶ行と同じ順番（--glass-i）に入れて、上から順に出す。
 * そうしないと、ガラスがまだふくらんでいる間に、見出しだけ先に出てしまう。
 * GlassSelect は高さ 48px の入力欄なので、入力欄の 36px のチップに合わせてここで組んだ。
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
/** 選ぶものではなく、押すと何かをする行（「プロバイダーを追加…」など）。いちばん下に並ぶ */
export type PickAction = { label: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean };

const ACTION = "\u0000action:";

/**
 * 選ぶ行ではないもの（見出しなど）を、行と同じ順番で出すための印。
 * 薄さは --glass-base で決める（Liquid Glass が出てくる間の透明度をかけ合わせる。ガラスが使えないときは opacity-* のクラスが効く）。
 */
const inLine = (i: number, base?: number) => ({ "data-glass-item": "", style: { "--glass-i": i, ...(base != null && { "--glass-base": base }) } as CSSProperties });

export function GlassPicker({ value, onChange, groups, actions, trigger, label, width = 300, rows = "two", status, footer, onOpenChange, className, tone }: {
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
}) {
  const popup = useGlassPopup();
  let n = 0;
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
        data-glass-host=""
        aria-label={label}
        className={cn(
          "group/pick flex h-9 min-w-0 shrink items-center gap-1 rounded-full bg-transparent px-2.5 text-[13px] font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-accent/60",
          tone === "bad" ? "text-bad" : "text-mute hover:text-ink data-[open]:text-ink",
          className,
        )}
      >
        <GlassPopupAnchor popup={popup} />
        {trigger}
        <ChevronDown className="size-3.5 shrink-0 transition-transform duration-300 group-data-[open]/pick:rotate-180" />
      </SelectTrigger>
      <SelectContent
        data-glass-popup=""
        data-glass-skip=""
        side="top"
        align="start"
        sideOffset={12}
        collisionPadding={10}
        style={{ width, "--pick-h": "var(--available-height)" } as CSSProperties}
        className="flex max-w-[calc(100vw-24px)] flex-col rounded-3xl p-1.5 text-[14px] text-ink outline-none data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900"
      >
        <GlassPopupSurface popup={popup} />
        {/* 知らせと注意書きも一覧の中に置く：一覧はガラスに乗って動くので、外に置くと動きから取り残される */}
        <SelectList className="scroll-soft max-h-[min(26rem,calc(var(--pick-h)-24px))] min-h-0 overflow-y-auto rounded-[18px] outline-none">
          {status && <div {...inLine(n++, 0.7)} className="px-3 pt-1.5 pb-1 text-[12.5px] leading-snug opacity-70" role="status">{status}</div>}
          {groups.map((g, gi) => (
            <Fragment key={gi}>
              {/* 区切り線は、次の見出しと同時に出す */}
              {gi > 0 && <SelectSeparator {...inLine(n, 0.1)} className="mx-3 my-1.5 h-px bg-current opacity-10" />}
              <SelectGroup>
                {g.label && <SelectGroupLabel {...inLine(n++, 0.5)} className="px-3 pt-1.5 pb-1 text-[11.5px] font-semibold opacity-50">{g.label}</SelectGroupLabel>}
                {g.items.map((it) => (
                  <SelectItem
                    key={it.value}
                    value={it.value}
                    label={it.label}
                    disabled={it.disabled}
                    title={it.note}
                    style={{ "--glass-i": n++ } as CSSProperties}
                    className={cn(
                      "relative flex cursor-pointer items-center gap-3 rounded-2xl px-3 outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-black/8 data-[selected]:font-semibold dark:data-[highlighted]:bg-white/12",
                      rows === "two" ? "min-h-12 py-1.5" : "min-h-9 py-1",
                    )}
                  >
                    {it.icon}
                    {rows === "two" ? (
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate font-medium", it.mono && "font-mono text-[13px]")}>{it.label}</span>
                        {it.note && <span className="block truncate text-[12px] font-normal opacity-60">{it.note}</span>}
                      </span>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-baseline gap-2">
                        <span className={cn("shrink-0 font-medium", it.mono && "font-mono text-[13px]")}>{it.label}</span>
                        {it.note && <span className="min-w-0 truncate text-[12px] font-normal opacity-60">{it.note}</span>}
                      </span>
                    )}
                    <SelectItemIndicator className="shrink-0"><Check className="size-4" /></SelectItemIndicator>
                  </SelectItem>
                ))}
              </SelectGroup>
            </Fragment>
          ))}
          {actions && actions.length > 0 && (
            <>
              <SelectSeparator {...inLine(n, 0.1)} className="mx-3 my-1.5 h-px bg-current opacity-10" />
              {actions.map((a, i) => (
                <SelectItem
                  key={i}
                  value={`${ACTION}${i}`}
                  label={a.label}
                  disabled={a.disabled}
                  style={{ "--glass-i": n++ } as CSSProperties}
                  className="flex min-h-10 cursor-pointer items-center gap-3 rounded-2xl px-3 font-medium text-accent outline-none select-none data-[disabled]:opacity-40 data-[highlighted]:bg-black/8 dark:data-[highlighted]:bg-white/12 [&_svg]:size-4"
                >
                  {a.icon}
                  {a.label}
                </SelectItem>
              ))}
            </>
          )}
          {footer && <p {...inLine(n++, 0.5)} className="mt-1 px-3 pt-1 pb-1 text-[11.5px] leading-snug opacity-50">{footer}</p>}
        </SelectList>
      </SelectContent>
    </Select>
  );
}
