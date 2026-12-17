// 設定（色・外観・画面の大きさ）。保存して、変わったら画面に知らせる小さな入れ物
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MODES, THEMES, applyTheme, type Mode } from "./themes";
import { isTauri } from "./env";
import type { AgentKind, TeamConfig, TeamSlot } from "./types";

export type Settings = {
  color: string;
  mode: Mode;
  scale: number;
  /** true: ⌘ + Enter で送る（Enter は改行）/ false: Enter で送る（Shift + Enter で改行） */
  sendWithMod: boolean;
  /** サイドバーの下に出す名前 */
  name: string;
  /** 本物の AI が作業するフォルダ。空なら ~/Documents/Agent */
  cwd: string;
  /** AI に任せる範囲（AGENT_MODES） */
  agentMode: AgentMode;
  /** 最後に選んだ AI */
  model: string;
  /** Claude Code・Codex の中で選んだモデル（エージェントが出す選択肢の値）。空なら AI の既定 */
  agentModels: Partial<Record<AgentKind, string>>;
  /** Claude Code・Codex の考える深さ（同じく選択肢の値） */
  agentEffort: Partial<Record<AgentKind, string>>;
  /** DeepSeek の考える深さ。off は考えずにすぐ答える */
  deepseekEffort: DeepSeekEffort;
  /** 会話の欄の幅（px） */
  chatWidth: number;
  /** 左のタブ（サイドバー）の幅（px） */
  sideWidth: number;
  /** チーム（司令塔とサブエージェント）の編成 */
  team: TeamConfig;
};

export type AgentMode = "plan" | "ask" | "edits" | "auto" | "full";
export type DeepSeekEffort = "off" | "low" | "high" | "max";
export const DEEPSEEK_EFFORTS: { id: DeepSeekEffort; name: string; note: string }[] = [
  { id: "off", name: "off", note: "すぐに答えます。速くて安い" },
  { id: "low", name: "low", note: "少しだけ考えてから答えます" },
  { id: "high", name: "high", note: "しっかり考えてから答えます（DeepSeek の標準）" },
  { id: "max", name: "max", note: "いちばん深く考えます。時間と料金が増えます" },
];
export const AGENT_MODES: { id: AgentMode; name: string; note: string; danger?: boolean }[] = [
  { id: "plan", name: "計画だけ", note: "ファイルは変えずに、進め方の計画を立てます。" },
  { id: "ask", name: "毎回確認", note: "ファイルの書き換えやコマンドの前に、毎回確認します。" },
  { id: "edits", name: "編集は任せる", note: "作業フォルダの中の書き換えは確認しません。コマンドなどは確認します。" },
  { id: "auto", name: "おまかせ", note: "AI が危ないと判断した操作のときだけ確認します。" },
  { id: "full", name: "すべて許可", note: "確認せずに、ファイルの書き換えもコマンドもすべて実行します。信頼できる作業だけに使ってください。", danger: true },
];

/** 会話の欄と左のタブの幅の範囲と標準 */
export const CHAT_WIDTH = { min: 560, max: 1200, step: 20, base: 760 } as const;
export const SIDE_WIDTH = { min: 220, max: 420, step: 4, base: 268 } as const;
const clampTo = (v: unknown, r: { min: number; max: number; base: number }) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(r.max, Math.max(r.min, v))) : r.base;
const strings = (v: unknown): Partial<Record<AgentKind, string>> => {
  const out: Partial<Record<string, string>> = {};
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (typeof x === "string" && x) out[k] = x;
  return out;
};

export const NAME_MAX = 20;

/** サブエージェントの最大の人数 */
export const TEAM_MAX_SUBS = 6;
export const ROLE_MAX = 60;
/** 最初の編成：司令塔は Claude Code、サブはまだいない */
export const DEFAULT_TEAM: TeamConfig = { lead: { id: "lead", provider: "claude" }, subs: [], parallel: true };
const slot = (v: unknown): TeamSlot | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id || typeof o.provider !== "string" || !o.provider) return null;
  // 前の版の「deepseek-flash」などは、DeepSeek につないでそのモデルを使う席にする
  const old = /^deepseek-/.test(o.provider) ? o.provider : null;
  const model = old ?? (typeof o.model === "string" && o.model ? o.model : undefined);
  return { id: o.id, provider: old ? "deepseek" : o.provider, ...(model ? { model } : {}), ...(typeof o.role === "string" && o.role ? { role: o.role.slice(0, ROLE_MAX) } : {}) };
};
function teamOf(v: unknown): TeamConfig {
  if (!v || typeof v !== "object") return DEFAULT_TEAM;
  const o = v as Record<string, unknown>;
  const subs = (Array.isArray(o.subs) ? o.subs.map(slot).filter((x): x is TeamSlot => !!x) : []).slice(0, TEAM_MAX_SUBS);
  return { lead: slot(o.lead), subs, parallel: o.parallel !== false };
}

/**
 * 画面の大きさの段階（1 が標準）。
 * Mac アプリでは Safari の ⌘＋ と同じ仕組みで画面全体を拡大縮小する（src-tauri/src/lib.rs の set_ui_scale）。
 * Rust 側で受け付ける範囲（0.8〜1.6）の中に収めること。
 */
export const SCALES = [0.85, 1, 1.15, 1.3, 1.5] as const;
export const SCALE_NAMES: Record<number, string> = { 0.85: "小さめ", 1: "標準", 1.15: "大きめ", 1.3: "大きい", 1.5: "とても大きい" };

const THEME_KEY = "mac-agent-app:theme";
const SCALE_KEY = "mac-agent-app:ui-scale";
const PREFS_KEY = "mac-agent-app:prefs";

function read(key: string): unknown {
  try {
    const v = localStorage.getItem(key);
    return v == null ? undefined : JSON.parse(v);
  } catch {
    return undefined;
  }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 保存できない環境では、その回だけ有効 */ }
}

/** 決めてある段階のうち、いちばん近いもの（変な値が保存されていても安全に戻す） */
export function nearestScale(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 1;
  return SCALES.reduce<number>((best, s) => (Math.abs(s - n) < Math.abs(best - n) ? s : best), 1);
}

function load(): Settings {
  const t = (read(THEME_KEY) ?? {}) as { color?: unknown; mode?: unknown };
  const pref = (read(PREFS_KEY) ?? {}) as Record<string, unknown>;
  return {
    color: THEMES.some((x) => x.id === t.color) ? (t.color as string) : "blue",
    mode: MODES.some((m) => m.id === t.mode) ? (t.mode as Mode) : "auto",
    scale: nearestScale(read(SCALE_KEY)),
    sendWithMod: pref.sendWithMod === true,
    name: typeof pref.name === "string" ? pref.name.slice(0, NAME_MAX) : "j",
    cwd: typeof pref.cwd === "string" ? pref.cwd : "",
    agentMode: AGENT_MODES.some((m) => m.id === pref.agentMode) ? (pref.agentMode as AgentMode) : "ask",
    // 前の版の「deepseek-flash」などは、DeepSeek にする
    model: typeof pref.model === "string" ? pref.model.replace(/^deepseek-.*/, "deepseek") : "",
    agentModels: strings(pref.agentModels),
    agentEffort: strings(pref.agentEffort),
    deepseekEffort: DEEPSEEK_EFFORTS.some((e) => e.id === pref.deepseekEffort) ? (pref.deepseekEffort as DeepSeekEffort) : "high",
    chatWidth: clampTo(pref.chatWidth, CHAT_WIDTH),
    sideWidth: clampTo(pref.sideWidth, SIDE_WIDTH),
    team: teamOf(pref.team),
  };
}

let state = load();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/**
 * 画面側で大きさを反映する。
 * - Mac アプリ: 拡大そのものは Rust 側。ここでは --ui-scale を渡し、信号機ボタンにそろえる上の列が
 *   拡大されてもずれないようにする（index.css の --head-h など）
 * - ブラウザ: CSS の zoom で拡大する
 */
function applyScale(scale: number) {
  const root = document.documentElement;
  if (isTauri) root.style.setProperty("--ui-scale", String(scale));
  else if (scale === 1) root.style.removeProperty("zoom");
  else root.style.setProperty("zoom", String(scale));
}

function applyAll(s: Settings) {
  applyTheme(THEMES.find((t) => t.id === s.color) ?? THEMES[0], s.mode);
  applyScale(s.scale);
  // 会話の欄の幅（App.tsx の max-w-[var(--chat-w)]）
  document.documentElement.style.setProperty("--chat-w", `${s.chatWidth}px`);
}

// 最初の描画の前に色と大きさをあてて、ちらつきを防ぐ
if (typeof document !== "undefined") applyAll(state);

export const getSettings = () => state;
export function subscribeSettings(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings, getSettings);

export function updateSettings(patch: Partial<Settings>) {
  const next: Settings = {
    ...state,
    ...patch,
    scale: nearestScale(patch.scale ?? state.scale),
    name: (patch.name ?? state.name).slice(0, NAME_MAX),
    chatWidth: clampTo(patch.chatWidth ?? state.chatWidth, CHAT_WIDTH),
    sideWidth: clampTo(patch.sideWidth ?? state.sideWidth, SIDE_WIDTH),
    team: patch.team ? teamOf(patch.team) : state.team,
  };
  const scaleChanged = next.scale !== state.scale;
  state = next;
  applyAll(state);
  write(THEME_KEY, { color: state.color, mode: state.mode });
  write(SCALE_KEY, state.scale);
  write(PREFS_KEY, {
    sendWithMod: state.sendWithMod, name: state.name, cwd: state.cwd, agentMode: state.agentMode, model: state.model,
    agentModels: state.agentModels, agentEffort: state.agentEffort, deepseekEffort: state.deepseekEffort, chatWidth: state.chatWidth, sideWidth: state.sideWidth,
    team: state.team,
  });
  if (scaleChanged && isTauri) {
    invoke<number>("set_ui_scale", { scale: state.scale }).catch((e) => console.warn("画面の大きさを変えられませんでした", e));
  }
  notify();
}

/** ⌘＋ / ⌘− 用：一段ずつ大きく・小さくする */
export function stepScale(dir: 1 | -1) {
  const i = SCALES.indexOf(state.scale as (typeof SCALES)[number]);
  const j = Math.min(SCALES.length - 1, Math.max(0, (i < 0 ? SCALES.indexOf(1) : i) + dir));
  updateSettings({ scale: SCALES[j] });
}

// Mac アプリでは Rust 側に保存した大きさで起動している。画面側の記録と食い違っていたら、そちらに合わせる
if (isTauri) {
  invoke<number>("get_ui_scale")
    .then((native) => {
      const n = nearestScale(native);
      if (n === state.scale) return;
      state = { ...state, scale: n };
      applyScale(n);
      write(SCALE_KEY, n);
      notify();
    })
    .catch(() => { /* 古い版のアプリなど、コマンドがないときはそのまま */ });
}
