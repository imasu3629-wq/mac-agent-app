// Claude Code・Codex が出す「設定の選択肢」（ACP の configOptions）。モデル・考える深さ・権限のモードなど。
// 最後に知った選択肢を覚えておき、まだ AI を起動していないときもメニューに出せるようにする。
import { useSyncExternalStore } from "react";
import type { AgentKind } from "./types";
import type { AgentMode } from "./settings";

export type Choice = { value: string; name: string; description?: string };
export type ConfigOption = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  type: string;
  currentValue: string | boolean;
  options?: (Choice | { group: string; name: string; options: Choice[] })[];
};

/** 選択肢を平らにする（グループに分かれていることがある） */
export function choicesOf(o?: ConfigOption): Choice[] {
  if (!o || o.type !== "select" || !Array.isArray(o.options)) return [];
  return o.options.flatMap((x) => ("options" in x && Array.isArray(x.options) ? x.options : "value" in x ? [x as Choice] : []));
}

export const findOption = (list: ConfigOption[] | undefined, category: string) => list?.find((o) => o.category === category && o.type === "select");

/**
 * 設定の「AI に任せる範囲」と、それぞれの AI のモードの値。
 * Codex の「計画だけ」は、読むだけのモードと「計画を立てる」協力モードの組み合わせ
 */
export const MODE_VALUES: Partial<Record<AgentKind, Record<AgentMode, { mode: string; collaboration?: string }>>> = {
  claude: { plan: { mode: "plan" }, ask: { mode: "default" }, edits: { mode: "acceptEdits" }, auto: { mode: "auto" }, full: { mode: "bypassPermissions" } },
  codex: {
    plan: { mode: "read-only", collaboration: "plan" },
    ask: { mode: "read-only", collaboration: "default" },
    edits: { mode: "workspace-write", collaboration: "default" },
    auto: { mode: "agent", collaboration: "default" },
    full: { mode: "agent-full-access", collaboration: "default" },
  },
  // Antigravity（agy acp）のモードは default・accept-edits・auto・plan。「すべて許可」は auto にして、残った確認はこのアプリが自動で許可する
  agy: { plan: { mode: "plan" }, ask: { mode: "default" }, edits: { mode: "accept-edits" }, auto: { mode: "auto" }, full: { mode: "auto" } },
};

/** Effort（考える深さ）の呼び方。AI と同じ英語の名前（low・xhigh・max など）で出す */
const EFFORT_NAMES = new Set(["default", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"]);
export const effortName = (c: Choice) => (EFFORT_NAMES.has(c.value) ? c.value : c.name);
/** モデルの呼び方（英語の「Default (recommended)」だけ日本語にする） */
export const modelName = (c: Choice) => (c.value === "default" ? `標準${c.description ? `（${c.description}）` : ""}` : c.name);

// ---- 最後に知った選択肢 ----

const KEY = "mac-agent-app:agent-options";
type Cache = Partial<Record<AgentKind, ConfigOption[]>>;
let cache: Cache = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Cache) : {};
  } catch {
    return {};
  }
})();
const listeners = new Set<() => void>();

export function rememberOptions(kind: AgentKind, list: unknown) {
  if (!Array.isArray(list) || !list.length) return;
  cache = { ...cache, [kind]: list as ConfigOption[] };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* 覚えられなくても、その回は使える */ }
  listeners.forEach((l) => l());
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getAgentOptions = (kind: AgentKind) => cache[kind];
export const useAgentOptions = (kind: AgentKind | undefined) =>
  useSyncExternalStore(subscribe, () => (kind ? cache[kind] : undefined), () => (kind ? cache[kind] : undefined));
