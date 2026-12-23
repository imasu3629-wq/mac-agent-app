import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Cpu, RotateCcw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import type { ChipCompact } from "./GlassPicker";
import { cn } from "../../lib/utils";
/*
 * 入力欄の「モデルと思考量（Effort）」のチップ（ChatGPT のモデルの選び方に近い形）。
 * 押すと出る板の上にいまのモデル、その下に思考量のメーター。
 * - モデルの行を押すと、同じ板の中がモデルの一覧に替わる（選ぶと元に戻る。esc か「‹」でも戻る）
 * - メーターは、目盛りを押すか、つまみを横にドラッグして選ぶ。←→ キーでも動く
 * - 思考量のない AI では、押すとすぐにモデルの一覧を出す
 * - 見た目は GlassPicker と同じ（チップは index.css の .chip、板は .glass-menu と .pop）
 */
export type Choice = { value: string; label: string; note?: string };
export type PickerAction = { label: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function ModelEffortPicker({ label, name, models, model, onModel, modelText, mono, efforts, effort, onEffort, effortText, allowDefault, status, actions, footer, tone, compact, width = 320, className, onOpenChange }: {
  /** 読み上げの名前（「Claude Code のモデルと思考量（いまは …）」など） */
  label: string;
  /** AI の名前（見出しに使う） */
  name: string;
  models: Choice[];
  model: string | null;
  onModel: (value: string) => void;
  /** チップと板に出すモデルの名前 */
  modelText: string;
  /** モデルの名前を等幅にする（API のモデルの id） */
  mono?: boolean;
  /** 思考量の段階（少ない順）。ない AI ではモデルだけ */
  efforts?: Choice[];
  /** いまの思考量。null は AI の設定のまま（default） */
  effort?: string | null;
  onEffort?: (value: string | null) => void;
  /** チップに出す思考量の名前 */
  effortText?: string;
  /** 「AI の設定のまま（default）」に戻せるか */
  allowDefault?: boolean;
  /** 板の上に出す知らせ（読み込み中など） */
  status?: ReactNode;
  /** モデルの一覧の下に並べる行（「選択肢を読み込み直す」など） */
  actions?: PickerAction[];
  footer?: ReactNode;
  tone?: "bad";
  compact?: ChipCompact;
  width?: number;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const hasEffort = !!efforts?.length && !!onEffort;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"main" | "models">("main");
  const modelRow = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = models.find((m) => m.value === model);

  // 一覧に替えたら、選んでいるモデルへフォーカス。戻ったらモデルの行へ
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      if (view === "models") (list.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.current?.querySelector<HTMLElement>('[role="radio"]'))?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [view, open]);
  const back = () => { setView("main"); requestAnimationFrame(() => modelRow.current?.focus()); };

  return (
    <Popover
      open={open}
      onOpenChange={(next: boolean, details: { reason?: string; cancel: () => void }) => {
        // モデルの一覧で esc を押したら、閉じずに元の板へ戻る
        if (!next && details.reason === "escape-key" && view === "models" && hasEffort) { details.cancel(); back(); return; }
        if (next) setView(hasEffort ? "main" : "models");
        setOpen(next);
        onOpenChange?.(next);
      }}
    >
      <PopoverTrigger
        aria-label={label}
        data-compact={compact}
        className={cn(
          "chip group/pick min-w-0 shrink gap-1 px-2.5 text-[13px] font-medium",
          tone === "bad" ? "text-bad" : "text-mute hover:text-ink data-[open]:text-ink",
          className,
        )}
      >
        <Cpu className="size-4 shrink-0" />
        <span className={cn("min-w-0 truncate", mono && "font-mono text-[12.5px]")}>{modelText}</span>
        {hasEffort && effortText && (
          <span className="shrink-0 whitespace-nowrap">
            <span className="text-faint" aria-hidden>·</span> {effortText}
          </span>
        )}
        <ChevronDown className="size-3.5 shrink-0 transition-transform duration-150 group-data-[open]/pick:rotate-180" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={10}
        collisionPadding={10}
        aria-label={`${name} のモデルと思考量`}
        style={{ width }}
        className="glass-menu pop z-50 flex max-h-[min(30rem,calc(var(--available-height)-16px))] max-w-[calc(100vw-24px)] flex-col rounded-[18px] p-1.5 text-[14px] text-ink outline-none [backdrop-filter:none]"
      >
        {status && <div className="px-3 pt-1.5 pb-1 text-[12.5px] leading-snug text-mute" role="status">{status}</div>}
        {view === "main" ? (
          <div key="main" className="flex flex-col">
            {/* いまのモデル。押すと一覧に替わる */}
            <button
              ref={modelRow}
              type="button"
              onClick={() => setView("models")}
              aria-label={`モデルを変える（いまは ${modelText}）`}
              className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 py-1.5 text-left outline-none hover:bg-hover focus-visible:bg-hover"
            >
              <Cpu className="size-[18px] shrink-0 text-accent" />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-[14.5px] font-semibold", mono && "font-mono text-[13.5px]")}>{modelText}</span>
                <span className="block truncate text-[12px] text-mute">{current?.note ?? `${name} のモデル`}</span>
              </span>
              <span className="shrink-0 text-[12px] text-mute">変える</span>
              <ChevronRight className="size-4 shrink-0 text-mute" />
            </button>
            {hasEffort && (
              <>
                <div className="mx-3 my-1 h-px bg-line" />
                <EffortMeter levels={efforts!} value={effort ?? null} onChange={onEffort!} allowDefault={!!allowDefault} name={name} />
              </>
            )}
            {footer && <p className="mt-1 px-3 pt-1 pb-1 text-[11.5px] leading-snug text-faint">{footer}</p>}
          </div>
        ) : (
          <div key="models" className="flex min-h-0 flex-col">
            <div className="flex items-center gap-1 px-1 pt-0.5 pb-1">
              {hasEffort && (
                <button type="button" onClick={back} aria-label="戻る" className="grid size-8 shrink-0 place-items-center rounded-full text-mute outline-none hover:bg-hover hover:text-ink focus-visible:bg-hover">
                  <ChevronLeft className="size-[18px]" />
                </button>
              )}
              <p className={cn("text-[12px] font-semibold text-faint", !hasEffort && "px-2 pt-1")}>{name} のモデル</p>
            </div>
            <div
              ref={list}
              role="radiogroup"
              aria-label={`${name} のモデル`}
              className="scroll-soft min-h-0 flex-1 overflow-y-auto"
              onKeyDown={(e) => {
                // ↑↓ で項目を移る（選ぶのは Enter かスペース）
                const items = [...(list.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
                const at = items.indexOf(document.activeElement as HTMLElement);
                const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
                if (to === null || !items.length) return;
                e.preventDefault();
                items[(to + items.length) % items.length]?.focus();
              }}
            >
              {models.map((m) => {
                const on = m.value === model;
                return (
                  <button
                    key={m.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on || (!current && m === models[0]) ? 0 : -1}
                    title={m.note}
                    onClick={() => {
                      onModel(m.value);
                      if (hasEffort) back();
                      else { setOpen(false); onOpenChange?.(false); }
                    }}
                    className={cn("flex min-h-9 w-full items-center gap-3 rounded-[10px] px-3 py-1 text-left outline-none hover:bg-hover focus-visible:bg-hover", on && "font-semibold")}
                  >
                    <span className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span className={cn("shrink-0 font-medium", mono && "font-mono text-[13px]")}>{m.label}</span>
                      {m.note && <span className="min-w-0 truncate text-[12px] font-normal text-mute">{m.note}</span>}
                    </span>
                    {on && <Check className="size-4 shrink-0 text-accent" />}
                  </button>
                );
              })}
              {!models.length && <p className="px-3 py-2 text-[12.5px] text-mute">モデルの一覧がありません。</p>}
            </div>
            {actions && actions.length > 0 && (
              <>
                <div className="mx-3 my-1 h-px bg-line" />
                {actions.map((a, i) => (
                  <button key={i} type="button" disabled={a.disabled} onClick={a.onSelect} className="flex min-h-10 items-center gap-3 rounded-[10px] px-3 text-left font-medium text-accent outline-none hover:bg-hover focus-visible:bg-hover disabled:opacity-40 [&_svg]:size-4">
                    {a.icon}
                    {a.label}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * 思考量のメーター。段階が目盛りになり、選んだところまで色が付く。
 * 目盛りの名前は、ひとまとまりのラジオボタン（←→ で選ぶ）。線は、押したりドラッグしたりして選ぶためのもの
 */
function EffortMeter({ levels, value, onChange, allowDefault, name }: { levels: Choice[]; value: string | null; onChange: (v: string | null) => void; allowDefault: boolean; name: string }) {
  const track = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const n = levels.length;
  const idx = levels.findIndex((l) => l.value === value);
  const pos = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const cur = idx >= 0 ? levels[idx] : null;
  const pickAt = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    const i = Math.round(clamp((clientX - r.left) / r.width, 0, 1) * (n - 1));
    if (levels[i] && levels[i].value !== value) onChange(levels[i].value);
  };
  const focusAt = (i: number) => requestAnimationFrame(() => group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[i]?.focus());
  return (
    <div className="px-3 pt-1.5 pb-1">
      <div className="mb-2 flex items-baseline gap-2">
        <p className="flex-1 text-[12.5px] font-semibold text-mute">思考量（Effort）</p>
        <p className="text-[13px] font-semibold tabular-nums">{cur ? cur.label : <span className="font-medium text-mute">default</span>}</p>
      </div>
      {/* 線（押す・ドラッグする）。読み上げには、下の目盛りの名前を使う */}
      <div
        ref={track}
        aria-hidden
        className="relative mx-2.5 h-6 cursor-pointer touch-none select-none"
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); pickAt(e.clientX); }}
        onPointerMove={(e) => { if (dragging.current) pickAt(e.clientX); }}
        onPointerUp={() => { dragging.current = false; if (idx >= 0) focusAt(idx); }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]" />
        <div className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-accent transition-[width] duration-150" style={{ width: idx >= 0 ? `${pos(idx)}%` : 0 }} />
        {levels.map((l, i) => (
          <span key={l.value} className={cn("absolute top-1/2 size-2 -translate-1/2 rounded-full", idx >= 0 && i <= idx ? "bg-white/90" : "bg-[color-mix(in_srgb,var(--ink)_22%,transparent)]")} style={{ left: `${pos(i)}%` }} />
        ))}
        {idx >= 0 && (
          <span className="absolute top-1/2 size-5 -translate-1/2 rounded-full bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,.14),0_1px_2px_rgba(0,0,0,.18),0_3px_8px_-2px_rgba(0,0,0,.22)] transition-[left] duration-150" style={{ left: `${pos(idx)}%` }} />
        )}
      </div>
      {/* 目盛りの名前：押しても選べる */}
      <div
        ref={group}
        role="radiogroup"
        aria-label={`${name} の思考量`}
        className="relative mx-2.5 mt-1 h-7"
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
          const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : step ? clamp((idx < 0 ? (step > 0 ? -1 : n) : idx) + step, 0, n - 1) : -1;
          if (to < 0) return;
          e.preventDefault();
          onChange(levels[to].value);
          focusAt(to);
        }}
      >
        {levels.map((l, i) => {
          const on = i === idx;
          return (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (idx < 0 && i === 0) ? 0 : -1}
              title={l.note}
              onClick={() => onChange(l.value)}
              className={cn(
                "absolute top-0 rounded-md px-1 text-[12px] leading-6 whitespace-nowrap outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50",
                i === 0 ? "left-0 -translate-x-2.5" : i === n - 1 ? "right-0 translate-x-2.5" : "-translate-x-1/2",
                on ? "font-semibold text-accent" : "text-mute",
              )}
              style={i === 0 || i === n - 1 ? undefined : { left: `${pos(i)}%` }}
            >
              {l.label}
            </button>
          );
        })}
      </div>
      <div className="flex min-h-7 items-center gap-2">
        <p className="min-w-0 flex-1 text-[11.5px] leading-snug text-mute">{cur ? cur.note : `${name} の設定のまま（default）`}</p>
        {allowDefault && cur && (
          <button type="button" onClick={() => onChange(null)} className="flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-accent hover:bg-hover">
            <RotateCcw className="size-3" />default に戻す
          </button>
        )}
      </div>
    </div>
  );
}
