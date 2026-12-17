// 接続済みのプロバイダ。設定の「接続済みプロバイダ」・入力欄のメニュー・チームの一覧には、ここにあるものだけを出す。
// API キーは Rust 側がキーチェーンにしまい、ここには「…末尾4文字」と、選んだモデルだけを覚える。
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CATALOG, isCustomId, providerDef, type ProviderDef } from "./catalog";
import { hasBackend } from "./env";
import { uid } from "./utils";

export type ApiFormat = "openai" | "anthropic";
export type Connection = {
  /** 決まった AI は catalog の id。カスタム API は「custom-…」 */
  id: string;
  /** カスタム API の名前 */
  name?: string;
  /** API キーの「…末尾4文字」 */
  masked?: string;
  /** 使えるモデルの一覧（つないだときに API に聞いたもの） */
  models?: string[];
  /** 選んでいるモデル */
  model?: string;
  /** カスタム API の送り先（見せるためだけ。本当の送り先はキーと一緒に Rust 側がしまっている） */
  custom?: { base: string; format: ApiFormat };
  at: number;
};

const KEY = "mac-agent-app:connections";
const OLD_DEEPSEEK = "mac-agent-app:deepseek";
const PREFS = "mac-agent-app:prefs";

function read(): Connection[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return v.filter((c) => c && typeof c.id === "string" && (providerDef(c.id) || isCustomId(c.id)));
    }
    // 前の版から来たとき：Claude Code と Codex はそのまま使えるようにし、DeepSeek のキーがあれば引きつぐ
    if (localStorage.getItem(PREFS) === null) return [];
    const list: Connection[] = [{ id: "claude", at: Date.now() }, { id: "codex", at: Date.now() }];
    const old = JSON.parse(localStorage.getItem(OLD_DEEPSEEK) ?? "null") as { masked?: string } | null;
    if (old) {
      const prev = String(JSON.parse(localStorage.getItem(PREFS) ?? "{}").model ?? "");
      list.push({ id: "deepseek", masked: old.masked?.replace(/^sk-/, ""), models: ["deepseek-flash", "deepseek-v4-pro"], model: prev.startsWith("deepseek-") ? prev : "deepseek-flash", at: Date.now() });
    }
    write(list);
    return list;
  } catch {
    return [];
  }
}
function write(list: Connection[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 保存できなくても、その回は使える */ }
}

let state: Connection[] = read();
const listeners = new Set<() => void>();
function set(next: Connection[]) {
  state = next;
  write(next);
  listeners.forEach((l) => l());
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getConnections = () => state;
export const useConnections = () => useSyncExternalStore(subscribe, getConnections, getConnections);
export const connectionOf = (id: string | undefined) => state.find((c) => c.id === id);
export const isConnected = (id: string) => state.some((c) => c.id === id);

/** 画面に出す名前 */
export function connectionName(c: Connection | string | undefined): string {
  const conn = typeof c === "string" ? connectionOf(c) : c;
  const id = typeof c === "string" ? c : c?.id;
  if (conn?.name) return conn.name;
  return providerDef(id)?.name ?? (isCustomId(id) ? "カスタム API" : id ?? "");
}

function upsert(c: Connection) {
  set(state.some((x) => x.id === c.id) ? state.map((x) => (x.id === c.id ? { ...x, ...c } : x)) : [...state, c]);
}

export function setConnectionModel(id: string, model: string) {
  set(state.map((c) => (c.id === id ? { ...c, model } : c)));
}

/** 一覧から、最初に選ぶモデルを決める */
function firstModel(def: ProviderDef | undefined, models: string[], prev?: string): string | undefined {
  if (prev && models.includes(prev)) return prev;
  for (const p of def?.prefer ?? []) if (models.includes(p)) return p;
  // 1 つしかなければそれ。たくさんあるときは、選んでもらう
  return models.length === 1 ? models[0] : undefined;
}

type Connected = { masked: string; models: string[] };

/**
 * 決まった AI につなぐ。
 * - エージェント（Claude Code など）は、起動して話しかけられるか確かめる（verifyAgent）
 * - API は、キーを Rust 側で確かめてキーチェーンにしまう
 */
export async function connectProvider(def: ProviderDef, key: string, verifyAgent: (def: ProviderDef) => Promise<void>): Promise<Connection> {
  if (!hasBackend) throw new Error("プロバイダーは Mac アプリの中でだけつなげます。");
  const prev = connectionOf(def.id);
  if (def.agent) {
    let masked: string | undefined;
    if (def.needsKey) masked = (await invoke<Connected>("api_connect", { id: def.id, key })).masked;
    try {
      await verifyAgent(def);
    } catch (e) {
      // 確かめられなかったキーは残さない
      if (def.needsKey) await invoke("api_disconnect", { id: def.id }).catch(() => {});
      throw e;
    }
    const c: Connection = { id: def.id, masked, at: Date.now() };
    upsert(c);
    return c;
  }
  const res = await invoke<Connected>("api_connect", { id: def.id, key });
  const models = res.models.length ? res.models : def.suggested ?? [];
  const c: Connection = { id: def.id, masked: res.masked || undefined, models, model: firstModel(def, models, prev?.model), at: Date.now() };
  upsert(c);
  return c;
}

/** カスタム API につなぐ。モデルの一覧を聞けない API のときは、model に書いたものを使う */
export async function connectCustom(input: { name: string; base: string; format: ApiFormat; key: string; model: string }): Promise<Connection> {
  if (!hasBackend) throw new Error("プロバイダーは Mac アプリの中でだけつなげます。");
  const id = `custom-${uid()}`;
  const res = await invoke<Connected>("api_connect_custom", { id, base: input.base, format: input.format, key: input.key });
  const typed = input.model.trim();
  const models = res.models.length ? res.models : typed ? [typed] : [];
  if (!models.length) throw new Error("モデルの一覧を聞けませんでした。「モデル」の欄に使うモデルの名前を書いてください。");
  const c: Connection = {
    id,
    name: input.name.trim() || hostOf(input.base) || "カスタム API",
    masked: res.masked || undefined,
    models,
    model: typed && models.includes(typed) ? typed : firstModel(undefined, models) ?? (typed || undefined),
    custom: { base: input.base.trim().replace(/\/+$/, ""), format: input.format },
    at: Date.now(),
  };
  upsert(c);
  return c;
}

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return ""; } };

/** モデルの一覧を聞き直す */
export async function refreshModels(id: string): Promise<string[]> {
  const models = await invoke<string[]>("api_models", { id });
  const c = connectionOf(id);
  if (c && models.length) set(state.map((x) => (x.id === id ? { ...x, models, model: firstModel(providerDef(id), models, x.model) } : x)));
  return models;
}

/** つなぐのをやめる。キーチェーンのキーも消す */
export async function disconnect(id: string) {
  const def = providerDef(id);
  if (hasBackend && (def?.needsKey || def?.group === "api" || isCustomId(id))) await invoke("api_disconnect", { id });
  set(state.filter((c) => c.id !== id));
}

export { CATALOG };
