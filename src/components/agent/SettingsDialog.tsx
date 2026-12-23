import { useEffect, useId, useRef, useState } from "react";
import { GlassButton, GlassTabs } from "../liquid-glass";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { AnimatePresence, motion } from "motion/react";
import { Bot, ChartPie, Check, Crown, Folder, Keyboard, LayoutPanelLeft, Monitor, Moon, Palette, Plug, Plus, RefreshCw, RotateCcw, Sun, Users, X } from "lucide-react";
import { MODES, THEMES } from "../../lib/themes";
import { AGENT_MODES, CHAT_WIDTH, NAME_MAX, SCALES, SCALE_NAMES, SIDE_WIDTH, updateSettings, useSettings } from "../../lib/settings";
import { MOD, hasBackend, isTauri } from "../../lib/env";
import { notify } from "../../lib/notify";
import { connectionName, disconnect, refreshModels, setConnectionModel, useConnections, type Connection } from "../../lib/connections";
import { AgyAccounts } from "./AgyAccounts";
import { UsagePanel } from "./UsagePanel";
import { providerDef, isCustomId } from "../../lib/catalog";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";
import { slotNames } from "../../lib/team";
import { Kbd } from "./Kbd";
import { ProviderBadge } from "./ProviderBadge";
import { Switch } from "./Switch";
import { TextField } from "./TextField";

const MODE_ICON = { auto: Monitor, light: Sun, dark: Moon } as const;
/** 左のタブ。設定が多いので、種類ごとに分ける */
const TABS = [
  { id: "providers", name: "プロバイダー", icon: Plug },
  { id: "agent", name: "AI の作業", icon: Bot },
  { id: "usage", name: "使用量", icon: ChartPie },
  { id: "display", name: "表示", icon: Palette },
  { id: "input", name: "入力とプロフィール", icon: Keyboard },
] as const;
type TabId = (typeof TABS)[number]["id"];
let lastTab: TabId = "providers";
const pct = (s: number) => `${Math.round(s * 100)}%`;
// Liquid Glass のタブを行いっぱいに広げ、項目を同じ幅にする
const FILL = "flex! w-full *:data-[slot=segmented-control-item]:flex-1 *:data-[slot=segmented-control-item]:min-w-0 *:data-[slot=segmented-control-item]:px-1";

// 設定の画面。ウィンドウの中央にガラスの板が浮かぶ。Esc か外側のクリックで閉じる
export function SettingsDialog({ open, onClose, onCustomizeLayout, onOpenTeam, onAddProvider }: { open: boolean; onClose: () => void; /** レイアウトのカスタマイズを開く */ onCustomizeLayout: () => void; /** チームの編成を開く */ onOpenTeam: () => void; /** 「プロバイダーを追加」を開く */ onAddProvider: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const baseId = useId();
  // 閉じて開き直しても、前に見ていたタブを出す
  const [tab, setTab] = useState<TabId>(lastTab);
  const pickTab = (id: TabId) => { lastTab = id; setTab(id); };
  // 上下（横並びのときは左右）の矢印キーでタブを移る
  const moveTab = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : step ? (TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length : -1;
    if (to < 0) return;
    e.preventDefault();
    pickTab(TABS[to].id);
    requestAnimationFrame(() => document.getElementById(`${baseId}-tab-${TABS[to].id}`)?.focus());
  };
  // 親が描き直すたびに新しい関数が来ても、開閉の処理をやり直さないように ref で持つ
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // 開いたら中にフォーカスを移し、閉じたら元のボタンへ戻す
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => panel.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeRef.current(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [open]);

  // Tab でフォーカスが外へ出ないようにする
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter((el) => el.tabIndex >= 0);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="settings" className="absolute inset-0 z-[70] grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <div className="absolute inset-0 bg-black/15 backdrop-blur-[6px]" onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onKeyDown={trap}
            initial={{ opacity: 0, scale: 0.94, y: 14, filter: "blur(8px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: 8, filter: "blur(6px)" }}
            transition={spring}
            className="glass-strong sheen @container relative h-[min(640px,100%)] w-[min(800px,100%)] overflow-hidden rounded-[26px] outline-none"
          >
            <div className="flex h-full @max-[600px]:flex-col">
              {/* 左のタブ。狭いウィンドウでは上に横並び */}
              <nav className="flex w-[196px] shrink-0 flex-col border-r border-line px-3 pt-5 pb-4 @max-[600px]:w-full @max-[600px]:border-r-0 @max-[600px]:border-b @max-[600px]:pt-4 @max-[600px]:pb-2">
                <h2 id={titleId} className="mb-3 px-2.5 text-[17px] font-semibold tracking-tight @max-[600px]:mb-2">設定</h2>
                <div role="tablist" aria-label="設定の種類" aria-orientation="vertical" onKeyDown={moveTab} className="flex flex-col gap-0.5 @max-[600px]:flex-row @max-[600px]:[scrollbar-width:none] @max-[600px]:overflow-x-auto">
                  {TABS.map((t) => {
                    const on = t.id === tab;
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        id={`${baseId}-tab-${t.id}`}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        aria-controls={`${baseId}-panel`}
                        tabIndex={on ? 0 : -1}
                        onClick={() => pickTab(t.id)}
                        className={cn("relative flex min-h-9 shrink-0 items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] font-medium", on ? "text-ink" : "text-mute hover:bg-hover hover:text-ink")}
                      >
                        {on && <motion.span layoutId="settings-tab" transition={spring} className="absolute inset-0 rounded-[10px] bg-hover shadow-[0_0_0_0.5px_var(--line)]" aria-hidden />}
                        <Icon className={cn("relative size-[17px] shrink-0", on && "text-accent")} aria-hidden />
                        <span className="relative truncate">{t.name}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-auto px-2.5 text-[11.5px] leading-snug text-faint @max-[600px]:hidden">
                  <Kbd>{MOD} ,</Kbd> でいつでも開けます。変えた設定はすぐに保存されます。
                </p>
              </nav>
              <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${tab}`} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
                {/* タブの名前の行はスクロールしない（右上の閉じるボタンと、中身が重ならないように） */}
                <p className="shrink-0 px-5 pt-5 pr-14 pb-3 text-[15px] font-semibold tracking-tight @max-[600px]:pt-3">{TABS.find((t) => t.id === tab)!.name}</p>
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.14 }}
                  className="scroll-soft min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-1 pb-6"
                >
                  {tab === "providers" && <><ProvidersSection onAdd={onAddProvider} /><TeamSection onOpen={onOpenTeam} /></>}
                  {tab === "agent" && <AgentSection />}
                  {tab === "usage" && <UsagePanel />}
                  {tab === "display" && <><ScaleSection /><LayoutSection onCustomize={onCustomizeLayout} /><AppearanceSection /><AccentSection /></>}
                  {tab === "input" && <><InputSection /><ProfileSection /></>}
                </motion.div>
              </div>
            </div>
            <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={onClose} className="absolute top-3.5 right-3.5 z-10 grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="設定を閉じる">
              <X className="size-[17px]" />
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2 px-1">
        <h3 className="flex-1 text-[12.5px] font-semibold text-mute">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

// 文字やボタンなど、画面全体の大きさ
function ScaleSection() {
  const { scale } = useSettings();
  const index = Math.max(0, SCALES.indexOf(scale as (typeof SCALES)[number]));
  return (
    <Section title="表示の大きさ" aside={<span className="text-[13px] font-medium tabular-nums">{pct(scale)}<span className="ml-1 font-normal text-mute">{SCALE_NAMES[scale]}</span></span>}>
      <div className="rounded-[18px] bg-hover px-4 pt-3 pb-2.5">
        <div className="flex items-center gap-3">
          <span aria-hidden className="w-4 pb-5 text-center text-[12px] font-semibold text-mute">A</span>
          {/* スライダーと目盛りを同じ幅の箱に入れ、目盛りをつまみの止まる位置に置く（つまみの直径は index.css の .range の --knob） */}
          <div className="relative flex-1 pb-5">
            <input
              type="range"
              min={0}
              max={SCALES.length - 1}
              step={1}
              value={index}
              onChange={(e) => updateSettings({ scale: SCALES[Number(e.target.value)] })}
              aria-label="表示の大きさ"
              aria-valuetext={`${pct(scale)}（${SCALE_NAMES[scale]}）`}
              className="range block w-full cursor-default"
              style={{ ["--t" as string]: index / (SCALES.length - 1) }}
            />
            {/* 目盛り：押してもその大きさになる */}
            {SCALES.map((s, i) => (
              <button
                key={s}
                type="button"
                tabIndex={-1}
                onClick={() => updateSettings({ scale: s })}
                style={{ left: `calc(11px + (100% - 22px) * ${i / (SCALES.length - 1)})` }}
                className={cn("absolute bottom-0 -translate-x-1/2 rounded-md px-1 text-[11px] leading-4 tabular-nums hover:text-ink", i === index ? "font-semibold text-accent" : "text-faint")}
              >
                {pct(s)}
              </button>
            ))}
          </div>
          <span aria-hidden className="w-4 pb-5 text-center text-[19px] leading-none font-semibold text-mute">A</span>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 px-1 text-[12px] text-mute">
        <span className="flex flex-wrap items-center gap-1">
          <Kbd>{MOD} +</Kbd><Kbd>{MOD} −</Kbd>で一段ずつ、<Kbd>{MOD} 0</Kbd>で標準に戻ります。
        </span>
        <span className="flex-1" />
        <AnimatePresence initial={false}>
          {scale !== 1 && (
            <motion.button
              key="reset"
              type="button"
              onClick={() => updateSettings({ scale: 1 })}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              whileTap={{ scale: 0.94 }}
              className="flex min-h-8 shrink-0 items-center gap-1 rounded-full px-2.5 font-medium text-accent hover:bg-hover"
            >
              <RotateCcw className="size-3.5" />標準に戻す
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </Section>
  );
}

// チーム：司令塔とサブエージェントの編成。「編成する」で、ドラッグして置く画面を開く
function TeamSection({ onOpen }: { onOpen: () => void }) {
  const { team } = useSettings();
  const names = slotNames(team);
  return (
    <Section title="チーム（司令塔とサブエージェント）">
      <div className="space-y-2.5 rounded-[18px] bg-hover px-4 py-3">
        <div className="flex items-center gap-2.5">
          {team.lead ? <ProviderBadge provider={team.lead.provider} size={34} /> : <Users className="size-5 shrink-0 text-accent" aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-[14px] font-medium">
              <Crown className="size-3.5 shrink-0 text-accent" aria-hidden />
              <span className="truncate">司令塔：{team.lead ? names.get(team.lead.id) : "未設定"}</span>
            </p>
            <p className="mt-0.5 truncate text-[12px] text-mute">
              {team.subs.length ? `サブ ${team.subs.length} 人：${team.subs.map((s) => names.get(s.id)).join("・")}` : "サブはまだいません"}
            </p>
          </div>
          <button type="button" onClick={onOpen} className="min-h-9 shrink-0 rounded-full bg-accent px-3.5 text-[13px] font-medium text-white">編成する…</button>
        </div>
        <p className="text-[12px] leading-snug text-mute">司令塔が依頼を分けてサブに任せ、報告をまとめて答えます。入力欄のメニューで「チーム」を選ぶと使えます。</p>
      </div>
    </Section>
  );
}

// 会話の欄と左のタブの幅。「カスタマイズ」で、本物の画面を見ながら変える
function LayoutSection({ onCustomize }: { onCustomize: () => void }) {
  const { chatWidth, sideWidth } = useSettings();
  const changed = chatWidth !== CHAT_WIDTH.base || sideWidth !== SIDE_WIDTH.base;
  return (
    <Section title="レイアウト">
      <div className="flex items-center gap-3 rounded-[18px] bg-hover px-4 py-3">
        <LayoutPanelLeft className="size-5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium">会話の欄 {chatWidth}px・左のタブ {sideWidth}px</p>
          <p className="mt-0.5 text-[12px] leading-snug text-mute">{changed ? "変えた幅で表示しています。" : "標準の幅です。"}画面を見ながら変えられます。</p>
        </div>
        <button type="button" onClick={onCustomize} className="min-h-9 shrink-0 rounded-full bg-accent px-3.5 text-[13px] font-medium text-white">カスタマイズ…</button>
      </div>
    </Section>
  );
}

// 自動（Mac の設定に合わせる）・ライト・ダーク
function AppearanceSection() {
  const { mode } = useSettings();
  return (
    <Section title="外観">
      {/* Liquid Glass のタブ。選んだものへガラスのレンズが動く */}
      <GlassTabs
        aria-label="外観"
        size="md"
        value={mode}
        onValueChange={(v) => updateSettings({ mode: v })}
        className={FILL}
        options={MODES.map((m) => { const Icon = MODE_ICON[m.id]; return { value: m.id, label: m.name, icon: <Icon /> }; })}
      />
    </Section>
  );
}

// macOS と同じ並びの 8 色
function AccentSection() {
  const { color } = useSettings();
  const cur = THEMES.find((t) => t.id === color) ?? THEMES[0];
  return (
    <Section title="アクセントカラー" aside={<span className="text-[13px] font-medium">{cur.name}</span>}>
      <div className="grid grid-cols-8 gap-1 rounded-[18px] bg-hover px-2 py-2.5" role="radiogroup" aria-label="アクセントカラー">
        {THEMES.map((t) => {
          const on = t.id === cur.id;
          return (
            <motion.button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={t.name}
              title={t.name}
              onClick={() => updateSettings({ color: t.id })}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.88 }}
              className="grid place-items-center py-1"
            >
              <span className="relative grid size-9 place-items-center">
                {on && <motion.span layoutId="settings-theme-ring" transition={spring} className="absolute inset-0 rounded-full ring-2 ring-accent ring-offset-2 ring-offset-transparent" />}
                <span
                  className="size-7 rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,.45),0_2px_6px_-1px_rgba(0,0,0,.3)]"
                  style={{ background: `linear-gradient(135deg, light-dark(${t.accent2[0]}, ${t.accent2[1]}), light-dark(${t.accent[0]}, ${t.accent[1]}))` }}
                />
                <AnimatePresence>
                  {on && (
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring} className="absolute text-white">
                      <Check className="size-3.5" strokeWidth={3} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
            </motion.button>
          );
        })}
      </div>
    </Section>
  );
}

// 送るキー
function InputSection() {
  const { sendWithMod } = useSettings();
  return (
    <Section title="入力">
      <div className="rounded-[18px] bg-hover px-4 py-3">
        <Switch
          checked={sendWithMod}
          onChange={(v) => updateSettings({ sendWithMod: v })}
          label={`${MOD} + Enter で送る`}
          description={sendWithMod ? "Enter で改行します。長い文章を書くときに向いています。" : "いまは Enter で送り、Shift + Enter で改行します。"}
        />
      </div>
    </Section>
  );
}

// サイドバーの下に出る名前
function ProfileSection() {
  const { name } = useSettings();
  return (
    <Section title="プロフィール">
      <div className="rounded-[18px] bg-hover px-3 pt-2.5 pb-3">
        <TextField label="表示名" value={name} onChange={(v) => updateSettings({ name: v })} placeholder="名前" maxLength={NAME_MAX} hint="サイドバーの一番下に出ます。" />
      </div>
    </Section>
  );
}

// 本物の AI（Claude Code・Codex）が作業するフォルダと、任せる範囲
function AgentSection() {
  const { cwd, agentMode } = useSettings();
  const [shown, setShown] = useState<string>(cwd || "");
  // まだ決めていなければ、最初の値（~/Documents/Agent）を見せる
  useEffect(() => {
    if (cwd) { setShown(cwd); return; }
    if (isTauri) invoke<unknown>("agent_default_cwd").then((d) => { if (typeof d === "string" && d) { setShown(d); updateSettings({ cwd: d }); } }).catch(() => setShown(""));
  }, [cwd]);
  const pick = async () => {
    try {
      const dir = await openDialog({ directory: true, multiple: false, defaultPath: shown || undefined, title: "AI が作業するフォルダ" });
      if (typeof dir === "string" && dir) updateSettings({ cwd: dir });
    } catch (e) {
      notify({ kind: "error", title: "フォルダを選べませんでした", detail: String(e) });
    }
  };
  const reveal = () => shown && revealItemInDir(shown).catch((e) => notify({ kind: "error", title: "Finder で表示できませんでした", detail: String(e) }));
  const home = shown.match(/^\/Users\/[^/]+/)?.[0];
  const pretty = home ? "~" + shown.slice(home.length) : shown;
  const mode = AGENT_MODES.find((m) => m.id === agentMode) ?? AGENT_MODES[0];
  return (
    <Section title="AI エージェントの作業（Claude Code・Codex など）">
      <div className="space-y-3 rounded-[18px] bg-hover px-4 py-3">
        <div>
          <p className="text-[14px] font-medium">作業フォルダ</p>
          <p className="mt-0.5 text-[12px] leading-snug text-mute">AI はこのフォルダの中でファイルを読み書きし、コマンドを実行します。プロジェクトの会話では、そのプロジェクトのフォルダを使います。</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-bg/70 px-2.5 shadow-[0_0_0_0.5px_var(--line)]" title={shown}>
              <Folder className="size-4 shrink-0 text-accent" />
              <span className="truncate font-mono text-[12.5px]">{pretty || "（Mac アプリでだけ選べます）"}</span>
            </span>
            <button type="button" onClick={pick} disabled={!isTauri} className="min-h-9 shrink-0 rounded-full bg-bg/80 px-3 text-[13px] font-medium shadow-[0_0_0_0.5px_var(--line)] hover:bg-bg disabled:opacity-40">変更…</button>
            <button type="button" onClick={reveal} disabled={!isTauri || !shown} className="min-h-9 shrink-0 rounded-full px-2.5 text-[13px] font-medium text-accent hover:bg-bg/60 disabled:opacity-40">Finder で表示</button>
          </div>
        </div>
        <div>
          <p className="text-[14px] font-medium">任せる範囲</p>
          <GlassTabs
            aria-label="AI に任せる範囲"
            size="sm"
            value={agentMode}
            onValueChange={(v) => updateSettings({ agentMode: v })}
            className={cn("mt-2", FILL)}
            options={AGENT_MODES.map((m) => ({ value: m.id, label: <span className={cn(m.danger && "text-bad")} title={m.note}>{m.name}</span> }))}
          />
          <p className={cn("mt-1.5 px-1 text-[12px] leading-snug", mode.danger ? "text-bad" : "text-mute")}>{mode.note}次に送ったときから変わります。入力欄の盾のボタンからも変えられます。</p>
        </div>
      </div>
    </Section>
  );
}

// 接続済みのプロバイダ。つないだものだけを出す。新しくつなぐのは「プロバイダーを追加」から
function ProvidersSection({ onAdd }: { onAdd: () => void }) {
  const list = useConnections();
  return (
    <Section
      title="接続済みプロバイダ"
      aside={
        <GlassButton size="sm" material="tinted" onClick={onAdd} icon={<Plus strokeWidth={2.6} />} iconPosition="start" className="bg-accent text-white">
          プロバイダーを追加
        </GlassButton>
      }
    >
      {list.length ? (
        <ul className="overflow-hidden rounded-[18px] bg-hover">
          {list.map((c, i) => <li key={c.id} className={cn(i > 0 && "border-t border-line")}><ProviderItem c={c} /></li>)}
        </ul>
      ) : (
        <button type="button" onClick={onAdd} className="flex w-full flex-col items-center gap-1 rounded-[18px] border-2 border-dashed border-line px-4 py-5 text-center hover:border-accent/50">
          <span className="flex items-center gap-1 text-[14px] font-semibold text-accent"><Plus className="size-4" />プロバイダーを追加</span>
          <span className="text-[12px] text-mute">Claude Code・Codex・OpenAI・Gemini などをつなぐと、ここに出ます。</span>
        </button>
      )}
    </Section>
  );
}

function ProviderItem({ c }: { c: Connection }) {
  const def = providerDef(c.id);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"refresh" | "remove" | null>(null);
  const name = connectionName(c);
  const isApi = !def?.agent;
  const sub = def?.agent
    ? `AI エージェント${def.group === "cloud" ? "（クラウド）" : "（この Mac）"}${c.masked ? `・キー ${c.masked}` : ""}`
    : [isCustomId(c.id) ? c.custom?.base : def?.group === "local" ? "この Mac" : null, c.masked ? `キー ${c.masked}` : null].filter(Boolean).join("・");
  const refresh = async () => {
    setBusy("refresh");
    try {
      const m = await refreshModels(c.id);
      notify({ kind: "success", title: `${name} のモデルを読み直しました`, detail: `${m.length} 個` });
    } catch (e) {
      notify({ kind: "error", title: "モデルの一覧を読めませんでした", detail: String(e) });
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy("remove");
    try {
      await disconnect(c.id);
      notify({ kind: "info", title: `${name} を外しました`, detail: c.masked ? "キーチェーンのキーも消しました。" : undefined });
    } catch (e) {
      notify({ kind: "error", title: "外せませんでした", detail: String(e) });
      setBusy(null);
    }
  };
  return (
    <div className="px-3.5 py-2.5">
      <div className="flex items-center gap-2.5">
        <ProviderBadge provider={c.id} size={32} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{name}</p>
          {sub && <p className="truncate font-mono text-[11.5px] text-mute" title={sub}>{sub}</p>}
        </div>
        {!confirming && (
          <button type="button" onClick={() => setConfirming(true)} className="min-h-8 shrink-0 rounded-full px-2.5 text-[12.5px] font-medium text-bad hover:bg-bg/60">外す</button>
        )}
      </div>
      {isApi && (
        <div className="mt-2 flex items-center gap-2 pl-[42px]">
          <label className="text-[12px] text-mute" htmlFor={`model-${c.id}`}>モデル</label>
          <select
            id={`model-${c.id}`}
            value={c.model ?? ""}
            onChange={(e) => setConnectionModel(c.id, e.target.value)}
            className={cn("min-h-8 min-w-0 flex-1 rounded-[9px] bg-bg/70 px-2 font-mono text-[12.5px] shadow-[0_0_0_0.5px_var(--line)] outline-none focus:ring-2 focus:ring-accent/45", !c.model && "text-bad")}
          >
            {!c.model && <option value="">モデルを選んでください</option>}
            {(c.models ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button type="button" onClick={refresh} disabled={!!busy || !hasBackend} title="モデルの一覧を読み直す" aria-label={`${name} のモデルの一覧を読み直す`} className="grid size-8 shrink-0 place-items-center rounded-full text-mute hover:bg-bg/60 hover:text-ink disabled:opacity-40">
            <RefreshCw className={cn("size-3.5", busy === "refresh" && "animate-spin")} />
          </button>
        </div>
      )}
      {def?.agent === "agy" && <AgyAccounts />}
      {confirming && (
        <div className="mt-2 flex flex-wrap items-center gap-1 pl-[42px]">
          <span className="mr-1 text-[12.5px]">{c.masked ? "外して、キーチェーンのキーも消しますか？" : "一覧から外しますか？"}</span>
          <button type="button" onClick={remove} disabled={!!busy} className="min-h-8 rounded-full bg-bad px-3 text-[12.5px] font-medium text-white disabled:opacity-40">{busy === "remove" ? "外しています…" : "外す"}</button>
          <button type="button" onClick={() => setConfirming(false)} disabled={!!busy} className="min-h-8 rounded-full px-3 text-[12.5px] font-medium hover:bg-bg/60">やめる</button>
        </div>
      )}
    </div>
  );
}
