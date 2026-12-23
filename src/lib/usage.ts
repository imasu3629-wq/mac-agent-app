// 設定の「使用量」：つないだプロバイダの残りの量（プランの利用枠）。
// - Claude Code・Codex：ACP の quota/status（5 時間の枠と 1 週間の枠）
// - Antigravity：agy usage --json（Gemini のモデルと、Claude と GPT のモデルで枠が別）
// - API キーで使うもの：使った分だけ払うので、枠はない
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { hasBackend } from "./env";
import { loadQuota, onQuotaUpdate, type QuotaPool } from "./acpProvider";
import { providerDef } from "./catalog";
import type { AgentKind } from "./types";

/** 枠 1 つ。remaining は残りの割合（0〜1） */
export type Meter = { id: string; window: "5h" | "week" | "other"; label: string; remaining: number; resetsAt?: string };
/** 1 つの円にまとめる枠の組（Antigravity はモデルのグループごと） */
export type MeterGroup = { id: string; title: string; note?: string; meters: Meter[] };
export type Usage =
  | { status: "loading"; prev?: Usage }
  | { status: "ok"; groups: MeterGroup[]; extra?: string; account?: string; url?: string; at: number }
  | { status: "error"; message: string }
  /** 量を教えてくれないプロバイダ */
  | { status: "none"; reason: string };

const state = new Map<string, Usage>();
let snapshot: ReadonlyMap<string, Usage> = new Map();
const listeners = new Set<() => void>();
const set = (id: string, u: Usage) => {
  state.set(id, u);
  snapshot = new Map(state);
  listeners.forEach((l) => l());
};
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const getSnapshot = () => snapshot;
export const useUsage = () => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

/** 量を ACP で読む AI と、その接続の id */
const ACP_QUOTA: Partial<Record<AgentKind, string>> = { claude: "claude", codex: "codex" };
const WINDOW_NAMES = { "5h": "5 時間", week: "1 週間", other: "" } as const;
export const windowName = (m: Meter) => WINDOW_NAMES[m.window] || m.label;

const windowOf = (w: unknown): Meter["window"] => {
  const s = String(w ?? "").toUpperCase();
  if (s === "PT5H" || s === "5H") return "5h";
  if (s === "P7D" || s === "WEEKLY" || s === "P1W") return "week";
  return "other";
};
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** ACP の pools を、円にする形へ。5 時間の枠を先に並べる */
function fromPools(pools: QuotaPool[]): { groups: MeterGroup[]; extra?: string; url?: string } {
  const groups: MeterGroup[] = [];
  let extra: string | undefined;
  let url: string | undefined;
  for (const p of pools) {
    const meters: Meter[] = [];
    for (const m of p.meters ?? []) {
      if (typeof m.usedPercent === "number" && Number.isFinite(m.usedPercent)) {
        meters.push({ id: String(m.meterId ?? meters.length), window: windowOf(m.window), label: String(m.label ?? ""), remaining: clamp01(1 - m.usedPercent / 100), resetsAt: typeof m.resetsAt === "string" ? m.resetsAt : undefined });
      } else if (typeof m.remaining === "number" && p.poolId === "credits") {
        extra = `クレジット：残り ${m.remaining.toLocaleString()}${p.state === "exhausted" ? "（使い切り）" : ""}`;
      }
    }
    if (!meters.length) continue;
    meters.sort((a, b) => (a.window === "5h" ? -1 : b.window === "5h" ? 1 : 0));
    groups.push({ id: p.poolId, title: p.poolId === "plan" || p.poolId === "codex" ? "プランの利用枠" : p.label || p.poolId, meters });
    if (p.url && /^https:\/\//.test(p.url)) url ??= p.url;
  }
  return { groups, extra, url };
}

type AgyUsage = { email: string | null; groups: { name: string; description: string; buckets: { id: string; name: string; window: string; remainingFraction: number; resetTime?: string | null }[] }[] };
const AGY_GROUPS: Record<string, string> = { "Gemini Models": "Gemini のモデル", "Claude and GPT models": "Claude と GPT のモデル" };

function fromAgy(u: AgyUsage): MeterGroup[] {
  return u.groups
    .map((g, i) => ({
      id: g.name || String(i),
      title: AGY_GROUPS[g.name] ?? g.name,
      note: g.description.replace(/^Models within this group:\s*/i, "").trim() || undefined,
      meters: g.buckets
        .map((b) => ({ id: b.id, window: windowOf(b.window), label: b.name, remaining: clamp01(b.remainingFraction), resetsAt: b.resetTime || undefined }))
        .sort((a, b) => (a.window === "5h" ? -1 : b.window === "5h" ? 1 : 0)),
    }))
    .filter((g) => g.meters.length);
}

/** 量を読めるプロバイダか（読めないものは理由を返す） */
export function usageSupport(id: string): string | null {
  const def = providerDef(id);
  if (!def) return "使った分だけ払う API なので、プランの利用枠はありません。";
  if (def.agent === "agy" || (def.agent && ACP_QUOTA[def.agent])) return null;
  if (def.agent) return "この AI は、残りの量をこのアプリに教えてくれません。";
  if (def.group === "local") return "この Mac で動くので、利用枠はありません。";
  return "使った分だけ払う API なので、プランの利用枠はありません。";
}

const inflight = new Map<string, Promise<void>>();
const withTimeout = <T,>(p: Promise<T>, ms: number) => new Promise<T>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("時間がかかりすぎたので、やめました。もう一度読み直してください。")), ms);
  p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

/** そのプロバイダの量を読む。force でなければ、1 分以内に読んだものはそのまま使う */
export function loadUsage(id: string, force = false): Promise<void> {
  const cur = state.get(id);
  if (!force && cur?.status === "ok" && Date.now() - cur.at < 60_000) return Promise.resolve();
  const running = inflight.get(id);
  if (running) return running;
  const reason = usageSupport(id);
  if (reason) { set(id, { status: "none", reason }); return Promise.resolve(); }
  if (!hasBackend) { set(id, { status: "error", message: "Mac アプリの中でだけ読めます。" }); return Promise.resolve(); }
  const kind = providerDef(id)!.agent!;
  set(id, { status: "loading", prev: cur?.status === "ok" ? cur : undefined });
  const job = (async () => {
    try {
      if (kind === "agy") {
        const u = await withTimeout(invoke<AgyUsage>("agy_usage"), 60_000);
        set(id, { status: "ok", groups: fromAgy(u), account: u.email ?? undefined, at: Date.now() });
      } else {
        const pools = await withTimeout(loadQuota(kind), 90_000);
        if (!pools) { set(id, { status: "none", reason: "この AI は、残りの量をこのアプリに教えてくれません。" }); return; }
        const r = fromPools(pools);
        set(id, r.groups.length ? { status: "ok", ...r, at: Date.now() } : { status: "error", message: "残りの量がまだ届いていません。少しあとで読み直してください。" });
      }
    } catch (e) {
      set(id, { status: "error", message: e instanceof Error ? e.message : String(e) });
    } finally {
      inflight.delete(id);
    }
  })();
  inflight.set(id, job);
  return job;
}

// 会話の途中で届いた新しい量で、表示を入れ替える
onQuotaUpdate((kind, pools) => {
  const id = ACP_QUOTA[kind];
  if (!id || !state.has(id)) return;
  const r = fromPools(pools);
  if (r.groups.length) set(id, { status: "ok", ...r, at: Date.now() });
});
