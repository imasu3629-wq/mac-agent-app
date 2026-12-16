import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Crown, GripVertical, Plus, Trash2, Users, X } from "lucide-react";
import { ROLE_MAX, TEAM_MAX_SUBS, updateSettings, useSettings } from "../../lib/settings";
import { slotNames } from "../../lib/team";
import { useConnectedModels } from "../../lib/models";
import { useConnections } from "../../lib/connections";
import { formatTokens } from "../../lib/tokens";
import type { Model, TeamConfig, TeamSlot } from "../../lib/types";
import { cn, uid } from "../../lib/utils";
import { spring } from "../../lib/motion";
import { ProviderBadge } from "./ProviderBadge";
import { Switch } from "./Switch";
import { Tooltip } from "./Tooltip";

/** どこから持ち上げたか */
type Source = { from: "palette"; provider: string } | { from: "lead" } | { from: "sub"; id: string };
/** どこへ落とすか。palette に落とすと席から外す */
type Zone = "lead" | "subs" | "palette";
type Drag = { src: Source; provider: string; x: number; y: number; dx: number; dy: number; w: number; over: Zone | null };

const newSlot = (provider: string): TeamSlot => ({ id: uid(), provider });

/** その場所に落とせるか（落としても何も変わらないときは false） */
function canDrop(team: TeamConfig, src: Source, zone: Zone | null): boolean {
  if (!zone) return false;
  const full = team.subs.length >= TEAM_MAX_SUBS;
  if (src.from === "palette") return zone === "lead" || (zone === "subs" && !full);
  if (src.from === "lead") return zone === "palette" || (zone === "subs" && !full);
  return zone === "lead" || zone === "palette";
}

/** 落としたときに編成を変える */
function drop(team: TeamConfig, src: Source, zone: Zone): TeamConfig {
  if (src.from === "palette") {
    if (zone === "lead") return { ...team, lead: newSlot(src.provider) };
    if (zone === "subs") return { ...team, subs: [...team.subs, newSlot(src.provider)] };
    return team;
  }
  if (src.from === "lead") {
    if (!team.lead) return team;
    if (zone === "subs") return { ...team, lead: null, subs: [...team.subs, team.lead] };
    if (zone === "palette") return { ...team, lead: null };
    return team;
  }
  const i = team.subs.findIndex((s) => s.id === src.id);
  if (i < 0) return team;
  const slot = team.subs[i];
  if (zone === "palette") return { ...team, subs: team.subs.filter((s) => s.id !== src.id) };
  // サブを司令塔へ：入れ替える（いままでの司令塔は、そのサブがいた場所へ）
  if (zone === "lead") {
    const subs = [...team.subs];
    if (team.lead) subs.splice(i, 1, team.lead);
    else subs.splice(i, 1);
    return { ...team, lead: slot, subs };
  }
  return team;
}

/**
 * チームの編成。上に司令塔の席（1つ）、その下にサブエージェントの席、いちばん下につながっている AI の一覧。
 * 一覧から上の欄へドラッグして置く。一覧の AI は何度でも置けるので、司令塔とサブに同じ AI を置いてもよい。
 * ドラッグのほか、一覧のボタンでも置ける（キーボードでも使えるように）。
 */
export function TeamEditor({ open, onClose, using, onUse, onAddProvider }: { open: boolean; onClose: () => void; /** いまチームを選んでいるか */ using: boolean; onUse: () => void; /** 「プロバイダーを追加」を開く */ onAddProvider: () => void }) {
  const { team } = useSettings();
  const models = useConnectedModels();
  useConnections();
  const names = slotNames(team);
  const modelOf = (id: string) => models.find((m) => m.id === id);
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const zones = { lead: useRef<HTMLDivElement>(null), subs: useRef<HTMLDivElement>(null), palette: useRef<HTMLDivElement>(null) };
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const set = (next: TeamConfig) => updateSettings({ team: next });
  /** 席の AI がつながっていないとき */
  const missing = (provider: string): string | null => (modelOf(provider) ? null : "つながっていません（設定の「接続済みプロバイダ」でつなぐ）");

  // esc で閉じる（ドラッグ中なら、ドラッグだけやめる）。開いたら中にフォーカスを移す
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => panel.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (dragRef.current) { dragRef.current = null; setDrag(null); }
      else closeRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    return () => { clearTimeout(t); document.removeEventListener("keydown", onKey, true); before?.focus?.(); };
  }, [open]);

  const zoneAt = (x: number, y: number): Zone | null => {
    for (const z of ["lead", "subs", "palette"] as const) {
      const r = zones[z].current?.getBoundingClientRect();
      if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return z;
    }
    return null;
  };

  /** 押したところから 5px 動いたらドラッグを始める（動かさずに離したら、ふつうのクリック） */
  const startDrag = (e: React.PointerEvent<HTMLElement>, src: Source, provider: string) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input, textarea, select")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    let started = false;
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        started = true;
        document.body.style.userSelect = "none";
      }
      const next: Drag = { src, provider, x: ev.clientX, y: ev.clientY, dx: sx - rect.left, dy: sy - rect.top, w: Math.min(rect.width, 280), over: zoneAt(ev.clientX, ev.clientY) };
      dragRef.current = next;
      setDrag(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.style.userSelect = "";
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (d?.over && canDrop(team, d.src, d.over)) set(drop(team, d.src, d.over));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** ドラッグ中、その欄に落とせるなら光らせる */
  const zoneState = (z: Zone) => (drag ? (canDrop(team, drag.src, z) ? (drag.over === z ? "hot" : "can") : "no") : "idle");
  const zoneClass = (z: Zone) => {
    const s = zoneState(z);
    return cn(
      "rounded-[20px] transition-[background-color,box-shadow] duration-150",
      s === "can" && "shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--accent)_45%,transparent)]",
      s === "hot" && "bg-accent/10 shadow-[0_0_0_2px_var(--accent)]",
    );
  };
  const isDragging = (src: Source) =>
    !!drag && drag.src.from === src.from && (src.from !== "sub" || (drag.src.from === "sub" && drag.src.id === src.id));

  const setRole = (id: string, role: string) =>
    set({ ...team, subs: team.subs.map((s) => (s.id === id ? { ...s, role: role.slice(0, ROLE_MAX) || undefined } : s)) });
  const full = team.subs.length >= TEAM_MAX_SUBS;

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="team" className="absolute inset-0 z-[72] grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <div className="absolute inset-0 bg-black/15 backdrop-blur-[6px]" onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.94, y: 14, filter: "blur(8px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: 8, filter: "blur(6px)" }}
            transition={spring}
            className="glass-strong sheen scroll-soft @container relative max-h-full w-[min(640px,100%)] overflow-y-auto rounded-[26px] p-5 outline-none"
          >
            <div className="mb-1 flex items-center gap-2">
              <Users className="size-5 text-accent" aria-hidden />
              <h2 id={titleId} className="flex-1 text-[17px] font-semibold tracking-tight">チームの編成</h2>
              <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={onClose} className="grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="閉じる">
                <X className="size-[17px]" />
              </motion.button>
            </div>
            <p className="mb-4 text-[12.5px] leading-relaxed text-mute">
              司令塔が依頼を分けてサブエージェントに任せ、報告をまとめて答えます。下の一覧から AI をドラッグして置いてください。同じ AI を何度でも置けます（司令塔とサブに同じ AI を置いても、別々に動きます）。
            </p>

            {/* ---- 司令塔 ---- */}
            <section ref={zones.lead} aria-label="司令塔の席" className={cn("p-1", zoneClass("lead"))}>
              <h3 className="mb-1.5 flex items-center gap-1.5 px-2 text-[12.5px] font-semibold text-mute">
                <Crown className="size-3.5 text-accent" aria-hidden />司令塔<span className="font-normal text-faint">（1 つ）</span>
              </h3>
              {team.lead ? (
                <SlotCard
                  slot={team.lead}
                  name={names.get(team.lead.id) ?? ""}
                  lead
                  model={modelOf(team.lead.provider)}
                  warning={missing(team.lead.provider)}
                  onModel={(v) => team.lead && set({ ...team, lead: { ...team.lead, model: v || undefined } })}
                  dragging={isDragging({ from: "lead" })}
                  onPointerDown={(e) => team.lead && startDrag(e, { from: "lead" }, team.lead.provider)}
                  onRemove={() => set({ ...team, lead: null })}
                />
              ) : (
                <EmptySlot text="ここに AI を 1 つドラッグして、司令塔にします" hot={zoneState("lead") === "hot"} tall />
              )}
            </section>

            <div className="flex items-center justify-center gap-1.5 py-1.5 text-[11.5px] text-faint" aria-hidden>
              <span className="h-px w-10 bg-line" /><ArrowDown className="size-3.5" />分担して任せる<ArrowDown className="size-3.5" /><span className="h-px w-10 bg-line" />
            </div>

            {/* ---- サブエージェント ---- */}
            <section ref={zones.subs} aria-label="サブエージェントの席" className={cn("p-1", zoneClass("subs"))}>
              <h3 className="mb-1.5 flex items-center gap-1.5 px-2 text-[12.5px] font-semibold text-mute">
                <Users className="size-3.5 text-accent" aria-hidden />サブエージェント
                <span className="ml-auto font-normal tabular-nums text-faint">{team.subs.length} / {TEAM_MAX_SUBS}</span>
              </h3>
              <motion.ul layout className="grid grid-cols-1 gap-2 @[520px]:grid-cols-2">
                <AnimatePresence initial={false}>
                  {team.subs.map((s) => (
                    <motion.li key={s.id} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={spring}>
                      <SlotCard
                        slot={s}
                        name={names.get(s.id) ?? ""}
                        model={modelOf(s.provider)}
                        warning={missing(s.provider)}
                        onModel={(v) => set({ ...team, subs: team.subs.map((x) => (x.id === s.id ? { ...x, model: v || undefined } : x)) })}
                        dragging={isDragging({ from: "sub", id: s.id })}
                        onPointerDown={(e) => startDrag(e, { from: "sub", id: s.id }, s.provider)}
                        onRemove={() => set({ ...team, subs: team.subs.filter((x) => x.id !== s.id) })}
                        onPromote={() => set(drop(team, { from: "sub", id: s.id }, "lead"))}
                        onRole={(v) => setRole(s.id, v)}
                      />
                    </motion.li>
                  ))}
                  {!full && (
                    <motion.li key="add" layout className={cn(team.subs.length % 2 === 0 && "@[520px]:col-span-2")}>
                      <EmptySlot text={team.subs.length ? "ここにドラッグして、サブを足します" : "ここに AI をドラッグして、サブエージェントを置きます"} hot={zoneState("subs") === "hot"} />
                    </motion.li>
                  )}
                </AnimatePresence>
              </motion.ul>
              {team.lead && !team.subs.length && <p className="mt-1.5 px-2 text-[12px] text-mute">サブがいないあいだは、司令塔だけで答えます。</p>}
            </section>

            {/* ---- つながっている AI ---- */}
            <section ref={zones.palette} aria-label="つながっている AI" className={cn("mt-4 p-1", zoneClass("palette"))}>
              <h3 className="mb-1.5 flex items-center gap-1.5 px-2 text-[12.5px] font-semibold text-mute">
                つながっている AI
                <span className="font-normal text-faint">{drag && drag.src.from !== "palette" ? "— ここに落とすと席から外します" : "— 上の欄へドラッグ"}</span>
              </h3>
              <ul className="grid grid-cols-1 gap-2 @[520px]:grid-cols-2">
                {models.map((m) => (
                  <li key={m.id}>
                    <PaletteCard
                      model={m}
                      dragging={!!drag && drag.src.from === "palette" && drag.provider === m.id}
                      onPointerDown={(e) => startDrag(e, { from: "palette", provider: m.id }, m.id)}
                      onLead={() => set(drop(team, { from: "palette", provider: m.id }, "lead"))}
                      onSub={full ? undefined : () => set(drop(team, { from: "palette", provider: m.id }, "subs"))}
                    />
                  </li>
                ))}
                <li>
                  <button type="button" onClick={onAddProvider} className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-[16px] border-2 border-dashed border-line px-3 text-[13px] font-medium text-accent hover:border-accent/50">
                    <Plus className="size-4" />プロバイダーを追加
                  </button>
                </li>
              </ul>
            </section>

            <div className="mt-4 space-y-3 rounded-[18px] bg-hover px-4 py-3">
              <Switch
                checked={team.parallel}
                onChange={(v) => set({ ...team, parallel: v })}
                label="サブエージェントを同時に動かす"
                description={team.parallel ? "サブどうしは同時に作業します。同じサブに任せた作業は順番に行います。" : "サブは 1 人ずつ順番に作業します。同じフォルダのファイルを触る作業が重ならないので安全です。"}
              />
            </div>

            <div className="mt-4 flex items-center gap-2">
              <p className="flex-1 text-[12px] leading-snug text-mute">
                {using ? "いまはチームで送ります。" : "入力欄の「＋」の横のメニューで「チーム」を選ぶと、この編成で送ります。"}
                変えた編成はすぐに保存され、次に送ったときから使います。
              </p>
              {!using && (
                <button type="button" onClick={onUse} disabled={!team.lead} className="min-h-9 shrink-0 rounded-full bg-accent px-3.5 text-[13px] font-medium text-white disabled:opacity-40">
                  このチームを使う
                </button>
              )}
            </div>
          </motion.div>
          {/* 指についてくるカード */}
          {drag && createPortal(<Ghost drag={drag} ok={canDrop(team, drag.src, drag.over)} />, document.body)}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Ghost({ drag, ok }: { drag: Drag; ok: boolean }) {
  const m = useConnectedModels().find((x) => x.id === drag.provider);
  const removing = drag.over === "palette" && drag.src.from !== "palette";
  return (
    <div className="pointer-events-none fixed top-0 left-0 z-[200]" style={{ transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)`, width: drag.w }}>
      <motion.div
        initial={{ scale: 1, rotate: 0 }}
        animate={{ scale: 1.04, rotate: -1.5 }}
        transition={spring}
        className={cn("glass-strong flex items-center gap-2.5 rounded-[16px] px-3 py-2.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,.45)]", !ok && drag.over && "opacity-70")}
      >
        <ProviderBadge provider={drag.provider} size={30} />
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{m?.name ?? drag.provider}</span>
        {drag.over && ok && (
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white", removing ? "bg-bad" : "bg-accent")}>
            {removing ? "外す" : drag.over === "lead" ? "司令塔に" : "サブに"}
          </span>
        )}
      </motion.div>
    </div>
  );
}

function EmptySlot({ text, hot, tall }: { text: string; hot: boolean; tall?: boolean }) {
  return (
    <div className={cn(
      "grid place-items-center rounded-[16px] border-2 border-dashed px-4 text-center text-[13px] transition-colors",
      tall ? "min-h-[68px]" : "min-h-[60px]",
      hot ? "border-accent bg-accent/8 text-accent" : "border-line text-faint",
    )}>
      <span className="flex items-center gap-1.5"><Plus className="size-4" />{text}</span>
    </div>
  );
}

function SlotCard({ slot, name, model: m, lead, warning, dragging, onPointerDown, onRemove, onPromote, onRole, onModel }: {
  slot: TeamSlot;
  name: string;
  /** 席の AI（つながっていなければ undefined） */
  model?: Model;
  /** API のとき、この席で使うモデルを変える */
  onModel: (v: string) => void;
  lead?: boolean;
  warning: string | null;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onRemove: () => void;
  onPromote?: () => void;
  onRole?: (v: string) => void;
}) {
  const conn = useConnections().find((c) => c.id === slot.provider);
  return (
    <div
      onPointerDown={onPointerDown}
      className={cn(
        "group glass flex touch-none flex-col gap-2 rounded-[16px] px-3 py-2.5 transition-opacity select-none",
        lead && "shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--accent)_40%,transparent)]",
        dragging ? "opacity-35" : "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-center gap-2.5">
        <GripVertical className="-mx-1 size-4 shrink-0 text-faint" aria-hidden />
        <ProviderBadge provider={slot.provider} size={lead ? 36 : 30} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold">{name}</span>
          <span className={cn("block truncate text-[12px]", warning ? "text-bad" : "text-mute")}>
            {warning ?? (m ? `${m.agent ? "ファイルとコマンドを使える" : "会話だけ"} · ${formatTokens(m.contextWindow)}` : "")}
          </span>
        </span>
        {onPromote && (
          <button type="button" onClick={onPromote} title="司令塔にする（いまの司令塔はサブになります）" aria-label={`${name} を司令塔にする`} className="grid size-7 shrink-0 place-items-center rounded-full text-faint opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-accent focus-visible:opacity-100">
            <Crown className="size-3.5" />
          </button>
        )}
        <button type="button" onClick={onRemove} title="席から外す" aria-label={`${name} を${lead ? "司令塔" : "サブ"}から外す`} className="grid size-7 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-bad">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      {m?.api && conn && (
        <select
          value={slot.model ?? ""}
          onChange={(e) => onModel(e.target.value)}
          aria-label={`${name} のモデル`}
          className="min-h-8 w-full rounded-[10px] bg-bg/60 px-2 font-mono text-[12px] shadow-[0_0_0_0.5px_var(--line)] outline-none focus:ring-2 focus:ring-accent/45"
        >
          <option value="">{conn.model ? `プロバイダーの設定のまま（${conn.model}）` : "モデルを選んでください"}</option>
          {(conn.models ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      )}
      {onRole && (
        <input
          value={slot.role ?? ""}
          onChange={(e) => onRole(e.target.value)}
          maxLength={ROLE_MAX}
          placeholder="役割（任意）例: テストを書く係"
          aria-label={`${name} の役割`}
          className="min-h-8 w-full rounded-[10px] bg-bg/60 px-2.5 text-[12.5px] shadow-[0_0_0_0.5px_var(--line)] outline-none placeholder:text-faint focus:ring-2 focus:ring-accent/45"
        />
      )}
    </div>
  );
}

function PaletteCard({ model, dragging, onPointerDown, onLead, onSub }: {
  model: Model;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onLead: () => void;
  /** サブが満員なら undefined */
  onSub?: () => void;
}) {
  const small = "grid size-8 shrink-0 place-items-center rounded-full text-accent hover:bg-bg/70 disabled:opacity-40";
  return (
    <div
      onPointerDown={onPointerDown}
      title="ドラッグして、司令塔かサブの欄に置きます"
      className={cn("flex touch-none items-center gap-2.5 rounded-[16px] bg-hover px-3 py-2 select-none", dragging ? "ring-2 ring-accent/50" : "cursor-grab active:cursor-grabbing hover:bg-active")}
    >
      <ProviderBadge provider={model.id} size={30} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold">{model.name}</span>
        <span className="block truncate text-[11.5px] text-mute">{model.note}</span>
      </span>
      <Tooltip label="司令塔にする">
        <button type="button" onClick={onLead} className={small} aria-label={`${model.name} を司令塔にする`}>
          <Crown className="size-4" />
        </button>
      </Tooltip>
      <Tooltip label={onSub ? "サブに足す" : `サブは ${TEAM_MAX_SUBS} 人までです`}>
        <button type="button" onClick={onSub} disabled={!onSub} className={small} aria-label={`${model.name} をサブに足す`}>
          <Plus className="size-4" />
        </button>
      </Tooltip>
    </div>
  );
}
