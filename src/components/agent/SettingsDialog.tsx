import { useEffect, useId, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, Crown, Folder, KeyRound, LayoutPanelLeft, Monitor, Moon, RotateCcw, Sun, Users, X } from "lucide-react";
import { MODES, THEMES } from "../../lib/themes";
import { AGENT_MODES, CHAT_WIDTH, NAME_MAX, SCALES, SCALE_NAMES, SIDE_WIDTH, updateSettings, useSettings } from "../../lib/settings";
import { MOD, isTauri } from "../../lib/env";
import { notify } from "../../lib/notify";
import { openExternal } from "../../lib/openExternal";
import { DEEPSEEK_KEYS_URL, deleteDeepSeekKey, refreshDeepSeekKey, saveDeepSeekKey, useDeepSeekKey } from "../../lib/deepseek";
import { cn } from "../../lib/utils";
import { spring } from "../../lib/motion";
import { slotNames } from "../../lib/team";
import { Kbd } from "./Kbd";
import { ProviderBadge } from "./ProviderBadge";
import { Switch } from "./Switch";
import { TextField } from "./TextField";

const MODE_ICON = { auto: Monitor, light: Sun, dark: Moon } as const;
const pct = (s: number) => `${Math.round(s * 100)}%`;

// 設定の画面。ウィンドウの中央にガラスの板が浮かぶ。Esc か外側のクリックで閉じる
export function SettingsDialog({ open, onClose, onCustomizeLayout, onOpenTeam }: { open: boolean; onClose: () => void; /** レイアウトのカスタマイズを開く */ onCustomizeLayout: () => void; /** チームの編成を開く */ onOpenTeam: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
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
    const items = [...panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])")];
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
            className="glass-strong sheen scroll-soft relative max-h-full w-[min(500px,100%)] overflow-y-auto rounded-[26px] p-5 outline-none"
          >
            <div className="mb-4 flex items-center">
              <h2 id={titleId} className="flex-1 text-[17px] font-semibold tracking-tight">設定</h2>
              <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={onClose} className="grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="設定を閉じる">
                <X className="size-[17px]" />
              </motion.button>
            </div>
            <div className="space-y-5">
              <TeamSection onOpen={onOpenTeam} />
              <AgentSection />
              <ApiKeySection />
              <ScaleSection />
              <LayoutSection onCustomize={onCustomizeLayout} />
              <AppearanceSection />
              <AccentSection />
              <InputSection />
              <ProfileSection />
            </div>
            <p className="mt-5 flex items-center gap-1.5 text-[12px] text-faint">
              <Kbd>{MOD} ,</Kbd> でいつでも開けます。変えた設定はすぐに保存されます。
            </p>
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
      <div className="relative grid grid-cols-3 rounded-full bg-hover p-0.5" role="radiogroup" aria-label="外観">
        {MODES.map((m) => {
          const Icon = MODE_ICON[m.id];
          const on = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => updateSettings({ mode: m.id })}
              className={cn("relative flex h-9 items-center justify-center gap-1.5 rounded-full text-[13.5px]", on ? "font-semibold text-ink" : "text-mute hover:text-ink")}
            >
              {on && <motion.span layoutId="settings-mode-pill" transition={spring} className="glass-strong absolute inset-0 rounded-full" />}
              <Icon className="relative size-4" />
              <span className="relative">{m.name}</span>
            </button>
          );
        })}
      </div>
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
    <Section title="AI の作業（Claude Code・Codex）">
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
          <div className="relative mt-2 grid grid-cols-5 rounded-full bg-bg/50 p-0.5" role="radiogroup" aria-label="AI に任せる範囲">
            {AGENT_MODES.map((m) => {
              const on = m.id === agentMode;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={on} title={m.note} onClick={() => updateSettings({ agentMode: m.id })} className={cn("relative flex h-8 items-center justify-center rounded-full px-1 text-[12px] whitespace-nowrap", on ? "font-semibold" : "text-mute hover:text-ink", on && (m.danger ? "text-bad" : "text-ink"))}>
                  {on && <motion.span layoutId="settings-agent-mode" transition={spring} className="glass-strong absolute inset-0 rounded-full" />}
                  <span className="relative">{m.name}</span>
                </button>
              );
            })}
          </div>
          <p className={cn("mt-1.5 px-1 text-[12px] leading-snug", mode.danger ? "text-bad" : "text-mute")}>{mode.note}次に送ったときから変わります。入力欄の盾のボタンからも変えられます。</p>
        </div>
      </div>
    </Section>
  );
}

// API キーで使う AI（いまは DeepSeek）。キーは Mac のキーチェーンに入れ、画面には「sk-…末尾4文字」だけを出す
function ApiKeySection() {
  const key = useDeepSeekKey();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const inputId = useId();
  const registered = typeof key === "string";
  const showForm = isTauri && (!registered || editing);

  // 開くたびに、キーチェーンの様子を確かめ直す（中身は読まないので、Mac の許可の画面は出ない）
  useEffect(() => { void refreshDeepSeekKey(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const k = value.trim();
    if (!k || busy) return;
    setBusy("save");
    setError("");
    try {
      const masked = await saveDeepSeekKey(k);
      setValue("");
      setEditing(false);
      notify({ kind: "success", title: "DeepSeek の API キーを登録しました", detail: `${masked} をキーチェーンに保存しました。` });
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy("delete");
    setError("");
    try {
      await deleteDeepSeekKey();
      setConfirming(false);
      notify({ kind: "info", title: "DeepSeek の API キーを削除しました" });
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(null);
    }
  };
  const cancelEdit = () => { setEditing(false); setValue(""); setError(""); };
  const plain = "min-h-8 shrink-0 rounded-full px-3 text-[13px] font-medium hover:bg-bg/60 disabled:opacity-40";

  return (
    <Section title="API キー">
      <div className="space-y-2.5 rounded-[18px] bg-hover px-4 py-3">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 shrink-0 text-accent" />
          <p className="flex-1 text-[14px] font-medium">DeepSeek</p>
          {registered ? (
            <span className="flex items-center gap-1.5 text-[12.5px] text-mute">
              <span className="size-2 rounded-full bg-ok" aria-hidden />
              登録済み{key && <span className="font-mono text-ink">{key}</span>}
            </span>
          ) : key === null ? (
            <span className="text-[12.5px] text-mute">未登録</span>
          ) : null}
        </div>
        <p className="text-[12px] leading-snug text-mute">
          キーは Mac のキーチェーンに保存し、画面には末尾の4文字だけを出します。DeepSeek とは会話だけで、ファイルの操作はしません。使った分は DeepSeek の残高から引かれます。
        </p>
        {showForm && (
          <form onSubmit={save} className="flex items-center gap-2">
            <label htmlFor={inputId} className="sr-only">DeepSeek の API キー</label>
            <span className="flex min-h-9 min-w-0 flex-1 items-center rounded-[10px] bg-bg/70 px-2.5 shadow-[0_0_0_0.5px_var(--line)] ring-accent/45 focus-within:ring-2">
              <input
                id={inputId}
                type="password"
                value={value}
                onChange={(e) => { setValue(e.target.value); setError(""); }}
                placeholder="sk- で始まるキーを貼り付け"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus={editing}
                disabled={busy === "save"}
                className="w-full bg-transparent py-1.5 font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-faint"
              />
            </span>
            <button type="submit" disabled={!value.trim() || !!busy} className="min-h-9 shrink-0 rounded-full bg-accent px-3.5 text-[13px] font-medium text-white disabled:opacity-40">
              {busy === "save" ? "確かめています…" : "登録"}
            </button>
            {editing && <button type="button" onClick={cancelEdit} className={plain}>やめる</button>}
          </form>
        )}
        {error && <p role="alert" className="px-0.5 text-[12px] leading-snug text-bad">{error}</p>}
        <div className="-mx-1 flex flex-wrap items-center gap-1">
          {registered && !editing && !confirming && (
            <>
              <button type="button" onClick={() => { setEditing(true); setError(""); }} className={plain}>キーを変える</button>
              <button type="button" onClick={() => setConfirming(true)} className={cn(plain, "text-bad")}>削除</button>
            </>
          )}
          {confirming && (
            <>
              <span className="px-2 text-[12.5px]">キーチェーンから削除しますか？</span>
              <button type="button" onClick={remove} disabled={!!busy} className="min-h-8 shrink-0 rounded-full bg-bad px-3 text-[13px] font-medium text-white disabled:opacity-40">
                {busy === "delete" ? "削除しています…" : "削除する"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} disabled={!!busy} className={plain}>やめる</button>
            </>
          )}
          {!isTauri && <span className="px-2 text-[12.5px] text-mute">Mac アプリでだけ登録できます。</span>}
          <span className="flex-1" />
          <button type="button" onClick={() => void openExternal(DEEPSEEK_KEYS_URL)} className={cn(plain, "flex items-center gap-0.5 text-accent")}>
            キーを作る<ArrowUpRight className="size-3.5" />
          </button>
        </div>
      </div>
    </Section>
  );
}
